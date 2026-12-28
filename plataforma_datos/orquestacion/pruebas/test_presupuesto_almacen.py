"""Límite físico compartido entre procesos de publicación, probado sin red ni credenciales reales."""

import hashlib
import json
import unittest
from unittest import mock

from plataforma_datos.orquestacion import presupuesto_almacen as presupuesto
from plataforma_datos.orquestacion.configuracion_almacen_s3 import AlmacenS3Invalido
from plataforma_datos.orquestacion.pruebas.test_transferir_generacion import CONFIG, ENTORNO
from plataforma_datos.orquestacion.transferir_generacion import configuracion_privada

CORTE = "a" * 64
LIMITE = 6_000_000_000
PERFIL = {**CONFIG, "version": 2, "limiteBytes": LIMITE}


def configurar(perfil: dict) -> dict:
    """Prepara los tres ajustes que leería el ejecutor.

    Returns:
        Variables sintéticas del almacén.
    """
    return {**ENTORNO, "FARO_ALMACEN_S3": json.dumps(perfil)}


class PruebaPresupuesto(unittest.TestCase):
    """La reserva se adjudica antes de subir y nunca se devuelve por una respuesta perdida."""

    def setUp(self) -> None:
        """Simula el registro del presupuesto y las escrituras condicionales."""
        self.disponible = 10_000
        self.datos = presupuesto.registro(CORTE, LIMITE, LIMITE - self.disponible)
        self.guardados = 0

    def leer(self) -> tuple[bytes, str]:
        """Simula una lectura completa de la reserva.

        Returns:
            Cuerpo y revisión actual.
        """
        return self.datos, f'"{hashlib.sha256(self.datos).hexdigest()}"'

    def guardar(self, datos: bytes, revision: str) -> bool:
        """Actualiza el registro únicamente si la revisión coincide.

        Returns:
            Confirmación condicional.
        """
        if self.leer()[1] != revision:
            return False
        self.guardados += 1
        self.datos = datos
        return True

    def test_perfil_anterior_y_nuevo(self) -> None:
        """Solo el perfil con capacidad declarada utiliza el registro."""
        self.assertIsNone(configuracion_privada(ENTORNO).limite_bytes)
        self.assertEqual(configuracion_privada(configurar(PERFIL)).limite_bytes, LIMITE)
        for cambio in (None, True, 0, -1, 0.1, "6000000000", LIMITE + 1):
            with self.subTest(cambio=cambio), self.assertRaises((AlmacenS3Invalido, ValueError)):
                configuracion_privada(configurar({**PERFIL, "limiteBytes": cambio}))
        for perfil in ({**CONFIG, "version": 2}, {**PERFIL, "version": 1}, {**PERFIL, "extra": 0}):
            with self.assertRaises(ValueError):
                configuracion_privada(configurar(perfil))

    def test_limite_exacto_y_rechazo_sin_otra_escritura(self) -> None:
        """La reserva incluye el coste conservador de cada objeto, incluso si está vacío."""
        presupuesto.reservar(LIMITE, self.disponible - presupuesto.MARGEN_OBJETO, self.leer, self.guardar)
        self.assertEqual(json.loads(self.datos)["reservados"], LIMITE)
        with self.assertRaises(presupuesto.SinCapacidad):
            presupuesto.reservar(LIMITE, 0, self.leer, self.guardar)
        self.assertEqual(self.guardados, 1)

    def test_ausencia_pausa_corrupcion_o_perfil_ajeno_frenan_antes_del_put(self) -> None:
        """Cero escrituras sin estado de partida válido y habilitado."""
        j = json.loads(self.datos)
        for dato in (
            None,
            b"{}",
            b"[]",
            b"\xff",
            self.datos[:-1] + b',"reservados":0}',
            *(
                json.dumps({**j, k: v}, sort_keys=True, separators=(",", ":")).encode()
                for k, v in (
                    ("corte", ""),
                    ("habilitado", False),
                    ("habilitado", 1),
                    ("version", True),
                    ("limite", LIMITE + 1),
                    ("reservados", -1),
                    ("reservados", True),
                    ("otro", 0),
                )
            ),
        ):
            lectura = mock.Mock(return_value=None if dato is None else (dato, '"estado"'))
            with self.subTest(dato=dato), self.assertRaises(presupuesto.SinCapacidad):
                presupuesto.reservar(LIMITE, 1, lectura, self.guardar)
        self.assertEqual(self.guardados, 0)

    def test_no_se_reclaman_trazas_ni_rutas_arbitrarias(self) -> None:
        """El saldo solo puede reconocer datos sustituibles de los espacios que admite el escritor."""
        for clave in (
            "blobs/" + CORTE,
            "referencias/mantenimiento.json",
            "productos/../blobs/" + CORTE,
            "otro/" + CORTE,
            "productos/blobs/" + CORTE.upper(),
            "lotes/2023-02-29/blobs/" + CORTE,
            "agrupaciones/v2/artefactos/" + CORTE + ".sha256",
            "generaciones/" + CORTE + ".json.antiguo",
            "artefactos/../" + CORTE + ".json",
            "trabajos/" + CORTE + ".json",
        ):
            with self.subTest(clave=clave), self.assertRaises(presupuesto.SinCapacidad):
                presupuesto.registro(CORTE, LIMITE, LIMITE, renovables={clave: 3})
        with self.assertRaises(presupuesto.SinCapacidad):
            presupuesto.registro(CORTE, LIMITE, LIMITE, renovables={"productos/blobs/" + CORTE: True})
        with self.assertRaises(presupuesto.SinCapacidad):
            presupuesto.registro(
                CORTE, LIMITE, LIMITE, renovables={f"productos/blobs/{i:064x}": 10 for i in range(5000)}
            )

    def test_reserva_sin_confirmacion_deja_rastro_identificable(self) -> None:
        """La siguiente rotación reconoce una subida huérfana aunque el escritor no reciba respuesta."""
        clave = "productos/blobs/" + CORTE
        presupuesto.reservar(LIMITE, 1000, self.leer, self.guardar, clave=clave)
        presupuesto.reservar(LIMITE, 50, self.leer, self.guardar, clave="blobs/" + CORTE)
        self.assertEqual(json.loads(self.datos)["renovables"], {clave: 1000})
        with self.assertRaises(presupuesto.SinCapacidad):
            presupuesto.reservar(LIMITE, 400, self.leer, self.guardar, clave=clave)
        self.assertEqual(self.guardados, 2)

    def test_carrera_por_el_ultimo_espacio(self) -> None:
        """Dos escritores con la misma lectura no pueden adjudicarse los mismos bytes."""

        def interferir(datos: bytes, revision: str) -> bool:
            presupuesto.reservar(LIMITE, self.disponible - presupuesto.MARGEN_OBJETO, self.leer, self.guardar)
            return self.guardar(datos, revision)

        with self.assertRaises(presupuesto.SinCapacidad):
            presupuesto.reservar(LIMITE, self.disponible - presupuesto.MARGEN_OBJETO, self.leer, interferir)
        self.assertEqual(self.guardados, 1)

    def test_conflicto_transitorio_y_conflicto_persistente(self) -> None:
        """La contención se reintenta con estado fresco y un límite pequeño."""
        put = mock.Mock(side_effect=[False, False, True])
        presupuesto.reservar(LIMITE, 20, self.leer, put)
        self.assertEqual(put.call_count, 3)
        fallo = mock.Mock(return_value=False)
        with self.assertRaises(presupuesto.SinCapacidad):
            presupuesto.reservar(LIMITE, 20, self.leer, fallo)
        self.assertEqual(fallo.call_count, presupuesto.INTENTOS)

    def test_respuesta_perdida_no_libera_ni_repite(self) -> None:
        """Si se interrumpe la reserva, su saldo permanece consumido."""

        def perder(datos: bytes, revision: str) -> bool:
            self.guardar(datos, revision)
            raise TimeoutError

        with self.assertRaises(TimeoutError):
            presupuesto.reservar(LIMITE, 40, self.leer, perder)
        self.assertEqual(self.guardados, 1)
        self.assertEqual(
            json.loads(self.datos)["reservados"], LIMITE - self.disponible + 40 + presupuesto.MARGEN_OBJETO
        )
