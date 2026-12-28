"""Escrituras acotadas con el SDK S3 real y tráfico interceptado dentro del proceso."""

import gzip
import hashlib
import io
import json
import random
import tempfile
import unittest
from contextlib import redirect_stderr
from http import HTTPStatus
from pathlib import Path
from unittest import mock

from botocore.awsrequest import AWSPreparedRequest, AWSResponse

from plataforma_datos.comun import perfil_web, red
from plataforma_datos.orquestacion import presupuesto_almacen as presupuesto
from plataforma_datos.orquestacion.almacen_s3 import AlmacenS3, AlmacenS3NoDisponible
from plataforma_datos.orquestacion.claves_almacen_s3 import REFERENCIA
from plataforma_datos.orquestacion.configuracion_almacen_s3 import AlmacenS3Invalido
from plataforma_datos.orquestacion.pruebas.test_almacen_s3 import (
    BUCKET,
    CLAVE,
    CONTENIDO,
    HUELLA,
    PREFIJO,
    configuracion,
    http,
)
from plataforma_datos.orquestacion.pruebas.test_presupuesto_almacen import CORTE, LIMITE

SALDO = presupuesto.CLAVE_PRESUPUESTO


class PruebaPresupuestoS3(unittest.TestCase):
    """Pruebas del orden de las operaciones y de su capacidad de fallar sin escribir datos."""

    def setUp(self) -> None:
        """Crea un saldo habilitado, un almacén vacío y un detector de operaciones no permitidas."""
        self.enterContext(mock.patch("botocore.response.StreamingBody.set_socket_timeout", autospec=True))
        self.aviso = self.enterContext(redirect_stderr(io.StringIO()))
        self.instante = 0.0
        self.enterContext(mock.patch.object(red, "PAUSAS", red.PausasPorDominio(lambda: self.instante, self._dormir)))
        carpeta = Path(self.enterContext(tempfile.TemporaryDirectory()))
        identidad = carpeta / "identidad.json"
        identidad.write_text(
            json.dumps({"version": 1, "identidad": perfil_web.identidad_publica(perfil_web.perfil_chrome())})
        )
        self.enterContext(mock.patch.object(perfil_web, "RUTA_IDENTIDAD", identidad))
        self.almacen = self.enterContext(AlmacenS3(configuracion(limite_bytes=LIMITE)))
        self.ruta = carpeta / "contenido"
        self.ruta.write_bytes(CONTENIDO)
        self.objetos = {SALDO: presupuesto.registro(CORTE, LIMITE, 100_000)}
        self.sucesos = []
        self.saldo_estado = 200
        self.leer_estado = 404
        self.enterContext(
            mock.patch.object(self.almacen._cliente._endpoint.http_session, "send", side_effect=self._enviar)
        )

    def _dormir(self, segundos: float) -> None:
        self.instante += segundos

    def _enviar(self, peticion: AWSPreparedRequest) -> AWSResponse:
        base = f"https://almacen.example/{BUCKET}/{PREFIJO}/compacto/v2/"
        self.assertTrue(peticion.url.startswith(base))
        clave = peticion.url.removeprefix(base)
        self.assertIn(clave, {SALDO, CLAVE, REFERENCIA, getattr(self, "_clave_adicional", None)})
        self.sucesos.append((peticion.method, clave))
        if peticion.method == "GET":
            if clave not in self.objetos:
                return http(peticion, self.leer_estado)
            respuesta = http(peticion, 200, self.objetos[clave])
            respuesta.headers["etag"] = '"anterior"'
            return respuesta
        self.assertEqual(peticion.method, "PUT")
        if clave == SALDO:
            self.assertEqual(peticion.headers["If-Match"], b'"anterior"')
            if self.saldo_estado != HTTPStatus.OK:
                return http(peticion, self.saldo_estado)
        else:
            self.assertEqual(peticion.headers["If-None-Match"], b"*")
        self.objetos[clave] = peticion.body.read()
        return http(peticion, 200)

    def _guardar(self) -> None:
        self.almacen.guardar(CLAVE, self.ruta, HUELLA, len(CONTENIDO))

    def test_sin_espacio_se_puede_leer_pero_no_subir(self) -> None:
        """Un registro lleno no admite PUT de control ni de datos."""
        self.objetos[SALDO] = presupuesto.registro(CORTE, LIMITE, LIMITE)
        with self.assertRaises(presupuesto.SinCapacidad):
            self._guardar()
        with self.assertRaises(presupuesto.SinCapacidad):
            self.almacen.guardar_control(REFERENCIA, b"123", None)
        self.assertTrue(all(m == "GET" for m, _ in self.sucesos))
        self.assertEqual(self.aviso.getvalue().count("::warning title=Capacidad de Faro::"), 2)
        self.assertNotIn(HUELLA, self.aviso.getvalue())
        self.assertNotIn(REFERENCIA, self.aviso.getvalue())
        self.objetos[CLAVE] = gzip.compress(CONTENIDO, mtime=0)
        salida = self.ruta.with_name("recuperado")
        self.almacen.recuperar(CLAVE, salida, HUELLA, len(CONTENIDO))
        self.assertEqual(salida.read_bytes(), CONTENIDO)

    def test_ausencia_del_registro_no_inicializa_una_cuenta_a_cero(self) -> None:
        """Un 404 del presupuesto bloquea desde la primera escritura."""
        del self.objetos[SALDO]
        with self.assertRaises(presupuesto.SinCapacidad):
            self._guardar()
        self.assertEqual(self.sucesos, [("GET", CLAVE), ("GET", SALDO)])

    def test_no_se_comparte_una_huella_entre_copias_y_registros(self) -> None:
        """El mismo contenido tiene plazos distintos y la traza sobrevive a la retirada de una copia."""
        from plataforma_datos.orquestacion.espacios_almacen import lote, producto

        self._guardar()
        self._clave_adicional = f"productos/{CLAVE}"
        with producto():
            self._guardar()
            self.assertIn(self._clave_adicional, self.objetos)
            self.assertEqual(self.almacen._nombre(REFERENCIA), f"{PREFIJO}/compacto/v2/{REFERENCIA}")
            self.assertEqual(self.almacen._nombre(SALDO), f"{PREFIJO}/compacto/v2/{SALDO}")
            with self.assertRaises(AlmacenS3Invalido), lote("2024-02-29"):
                self._clave_adicional = f"lotes/2024-02-29/{CLAVE}"
                self._guardar()
                self.assertIn(self._clave_adicional, self.objetos)
                self.almacen.guardar(CLAVE, self.ruta, HUELLA, len(CONTENIDO) + 1)
            self.assertEqual(self.almacen._nombre(CLAVE), f"{PREFIJO}/compacto/v2/productos/{CLAVE}")
        self.assertEqual(self.almacen._nombre(CLAVE), f"{PREFIJO}/compacto/v2/{CLAVE}")
        self.assertEqual(len([s for s in self.objetos if s.endswith(CLAVE)]), 3)
        self.assertEqual(
            json.loads(self.objetos[SALDO])["renovables"],
            {clave: len(self.objetos[clave]) for clave in (f"productos/{CLAVE}", f"lotes/2024-02-29/{CLAVE}")},
        )
        with producto(), AlmacenS3(configuracion()) as anterior:
            self.assertEqual(anterior._nombre(CLAVE), f"{PREFIJO}/{CLAVE}")

    def test_fecha_invalida_o_ambigua_no_elige_un_espacio(self) -> None:
        """Solo se admite el día civil en formato canónico."""
        from plataforma_datos.orquestacion.espacios_almacen import lote

        for valor in ("", "2024-03", "20240229", "2026-02-29", "../productos", "2023-W01-1"):
            with self.subTest(valor=valor), self.assertRaises(ValueError), lote(valor):
                self.fail("ámbito de lote inválido")

    def test_contenido_existente_integro_no_se_carga_dos_veces(self) -> None:
        """Un reintento verifica el cuerpo remoto sin reservar ni volver a subir."""
        self._guardar()
        self._guardar()
        self.assertEqual(
            self.sucesos,
            [("GET", CLAVE), ("GET", SALDO), ("PUT", SALDO), ("PUT", CLAVE), ("GET", CLAVE), ("GET", CLAVE)],
        )
        self.assertEqual(
            json.loads(self.objetos[SALDO])["reservados"],
            100_000 + presupuesto.MARGEN_OBJETO + len(self.objetos[CLAVE]),
        )
        self.objetos[CLAVE] = b"otro"
        with self.assertRaises(AlmacenS3Invalido):
            self._guardar()
        self.assertEqual(self.sucesos[-1], ("GET", CLAVE))

    def test_solo_conserva_lote_y_resultado_en_el_perfil_compacto(self) -> None:
        """El motor mantiene la barrera de entradas y evita replicar cada corte intermedio completo."""
        from plataforma_datos.orquestacion import punto_de_retorno as puntos

        with (
            mock.patch.object(puntos, "_almacen_de_partida") as partida,
            mock.patch.object(puntos, "_vigilar_tramos") as vigilar,
            mock.patch.object(puntos, "_cerrar") as cerrar,
            mock.patch.object(puntos.reanudacion_de_entradas, "conservar_antes_del_paquete") as conservar,
            mock.patch.object(puntos, "_anotar_uso") as anotar,
        ):
            configuracion_mock = mock.Mock()
            motor = mock.Mock(side_effect=ValueError("fallo del motor"))
            with (
                self.assertRaisesRegex(ValueError, "fallo del motor"),
                puntos.conservar(configuracion_mock, self.ruta.parent, {}, self.almacen),
            ):
                conservar.return_value.__enter__.assert_called_once()
                motor()
            conservar.assert_called_once_with(configuracion_mock, self.ruta.parent, {}, self.almacen)
            conservar.return_value.__exit__.assert_called_once()
            partida.assert_not_called()
            vigilar.assert_not_called()
            cerrar.assert_not_called()
            anotar.assert_called_once_with(self.ruta.parent)

    def test_el_formato_heredado_sigue_admitiendo_puntos_de_retorno(self) -> None:
        """El perfil anterior conserva sin cambios el modo de guardado."""
        with AlmacenS3(configuracion()) as anterior:
            self.assertFalse(anterior.compacto)
        self.assertTrue(self.almacen.compacto)

    def test_lectura_acotada_y_exclusiva(self) -> None:
        """Solo se promueve un objeto íntegro, con una única secuencia gzip y el tamaño verificado."""
        valido = gzip.compress(CONTENIDO, mtime=0)
        comprimidos = (
            valido[:-1],
            valido + b"x",
            valido + gzip.compress(b"", mtime=0),
            b"",
            CONTENIDO,
            gzip.compress(CONTENIDO + b"x", mtime=0),
            gzip.compress(b"x" * 1_000_000, mtime=0),
        )
        for caso, z in enumerate(comprimidos):
            with self.subTest(caso=caso):
                self.objetos[CLAVE] = z
                salida = self.ruta.with_name(f"no-{caso}")
                with self.assertRaises(AlmacenS3Invalido):
                    self.almacen.recuperar(CLAVE, salida, HUELLA, len(CONTENIDO))
                self.assertFalse(salida.exists())
                self.assertFalse(list(salida.parent.glob(".objeto-*")))

    def test_redondeo_salida_vacia_y_objetos_grandes(self) -> None:
        """Se mide lo enviado y se mantiene la identidad del contenido original."""
        for n, b in enumerate((b"", b"z" * 2_000_000, bytes(range(256)) * 1000, random.Random(191).randbytes(220_000))):
            with self.subTest(caso=n):
                h = hashlib.sha256(b).hexdigest()
                clave = f"blobs/{h}"
                self.ruta.write_bytes(b)
                self._clave_adicional = clave
                antes = json.loads(self.objetos[SALDO])["reservados"]
                self.almacen.guardar(clave, self.ruta, h, len(b))
                self.assertEqual(gzip.decompress(self.objetos[clave]), b)
                self.assertEqual(
                    json.loads(self.objetos[SALDO])["reservados"],
                    antes + presupuesto.MARGEN_OBJETO + len(self.objetos[clave]),
                )
                salida = self.ruta.with_name(f"salida-{n}")
                self.almacen.recuperar(clave, salida, h, len(b))
                self.assertEqual(salida.read_bytes(), b)

    def test_control_reservado_y_saldo_inaccesible_al_consumidor(self) -> None:
        """La aplicación no puede escribir el saldo mediante la interfaz de controles."""
        with self.assertRaises(AlmacenS3Invalido):
            self.almacen.guardar_control(SALDO, b"{}", None)
        with self.assertRaises(AlmacenS3Invalido):
            self.almacen.leer_control(SALDO, 100)
        self.assertTrue(self.almacen.guardar_control(REFERENCIA, b"{}", None))
        self.assertEqual(self.sucesos, [("GET", SALDO), ("PUT", SALDO), ("PUT", REFERENCIA)])

    def test_cota_sin_confirmar_nunca_deja_subir(self) -> None:
        """Un conflicto continuado, un error del servicio y una lectura denegada no permiten cargar."""
        self.saldo_estado = 412
        with self.assertRaises(presupuesto.SinCapacidad):
            self._guardar()
        self.saldo_estado = 503
        with self.assertRaises(AlmacenS3NoDisponible):
            self._guardar()
        self.leer_estado = 403
        with self.assertRaises(AlmacenS3NoDisponible):
            self._guardar()
        self.assertNotIn(("PUT", CLAVE), self.sucesos)
