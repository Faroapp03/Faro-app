"""Presupuesto y limpieza bajo interrupciones, escasez y lecturas contradictorias."""

import hashlib
import json
import unittest
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

from plataforma_datos.orquestacion import almacen_trabajos as trabajos
from plataforma_datos.orquestacion import presupuesto_almacen as p
from plataforma_datos.orquestacion import rotacion_almacen as giro
from plataforma_datos.orquestacion.pruebas.test_publicaciones_almacen import historial, huella, solicitud
from plataforma_datos.orquestacion.publicaciones_almacen import codificar
from plataforma_datos.orquestacion.restauracion_rotacion import Alcance

HOY = datetime(2026, 12, 30, 12, tzinfo=UTC)
ANTES = HOY - timedelta(days=12)
CLAVE = "faro/compacto/v2/"
NUEVA = "productos/blobs/" + "b" * 64
COMPARTIDA = "productos/blobs/" + "a" * 64
ANTIGUA = "productos/blobs/" + "c" * 64
CADUCADO = "lotes/2026-12-19/blobs/" + "d" * 64
RECIENTE = "lotes/2026-12-25/blobs/" + "e" * 64
REINTENTO = "lotes/2026-12-19/blobs/" + "f" * 64
INDICE = "agrupaciones/v2/generaciones/" + "a" * 64 + ".sha256"
AJENO = "productos/blobs/" + "f" * 64
TRAZA = "blobs/" + "c" * 64
FIJAS = frozenset({NUEVA, COMPARTIDA})
ASIENTOS = codificar(historial())
NUEVOS = codificar(historial(4))
PLAN = Alcance(NUEVOS, FIJAS)
LIMITE = 6_000_000_000


def pieza(n: int, instante: datetime = ANTES) -> giro.Pieza:
    """Crea un objeto con fecha y revisión explícitas.

    Returns:
        Fila de inventario del almacén simulado.
    """
    return giro.Pieza(n, f'"f{n}"', instante)


class Simulado:
    """Imita la cuenta protegida con facturación conjunta y cortes tras cambiar el estado."""

    prefijo = CLAVE
    limite = LIMITE

    def __init__(self) -> None:
        self.mapa = {
            CLAVE + k: pieza(1500)
            for k in (NUEVA, COMPARTIDA, ANTIGUA, CADUCADO, RECIENTE, REINTENTO, INDICE, AJENO, TRAZA)
        }
        self.mapa["antiguo/"] = pieza(300_000)
        self.mapa[CLAVE + REINTENTO] = pieza(1500, HOY)
        self.mapa[CLAVE + INDICE] = pieza(64)
        self.mapa[CLAVE + "referencias/mantenimiento.json"] = giro.Pieza(2, '"ref"', ANTES)
        for i in range(1, 5):
            self.mapa[CLAVE + trabajos._clave(solicitud(i))] = pieza(250)
        self.ref = ({"version": 1, "trabajo": solicitud(4), "revisionReserva": 4}, '"ref"', b"{}")
        self.piezas = {
            k: self.mapa[CLAVE + k].tamano for k in (NUEVA, COMPARTIDA, ANTIGUA, CADUCADO, RECIENTE, REINTENTO, INDICE)
        }
        self.controles = {}
        self.borrados = []
        self.autorizadas = set()
        self.listados = 0
        self.fallar = ""
        self.web = huella(3)
        self.mutar = 0
        self._cambiar(p.CLAVE_PRESUPUESTO, p.registro("a" * 64, LIMITE, 2_000_000, renovables=self.piezas))
        self._cambiar(p.CLAVE_PUBLICACIONES, ASIENTOS)

    def _cambiar(self, k: str, v: bytes) -> None:
        tag = '"' + hashlib.sha256(v).hexdigest() + '"'
        self.controles[k] = (v, tag)
        self.mapa[CLAVE + k] = giro.Pieza(len(v), tag, HOY)

    def listar(self) -> dict[str, giro.Pieza]:
        """Enumera todo, con opción de cambiar una pieza tras la primera lectura.

        Returns:
            Copia del estado.
        """
        self.listados += 1
        if self.mutar == self.listados:
            k = CLAVE + ANTIGUA
            self.mapa[k] = replace(self.mapa[k], etag='"otro"')
        return self.mapa.copy()

    def leer(self, k: str) -> tuple[bytes, str]:
        """Devuelve el control y su versión.

        Returns:
            Bytes originales y ETag.
        """
        return self.controles[k]

    def cambiar(self, k: str, v: bytes, tag: str) -> bool:
        """Compara la revisión bajo una única operación.

        Returns:
            Éxito de la comparación.

        Raises:
            OSError: Si se simula la pérdida de respuesta.
        """
        if self.fallar == "cas" or self.leer(k)[1] != tag:
            return False
        self._cambiar(k, v)
        if self.fallar == k:
            raise OSError("corte")
        return True

    def acotar(self, pausa: tuple[bytes, str], candidatas: frozenset[str], protegidas: frozenset[str]) -> None:
        """Cierra el permiso de retirada sobre la selección comprobada."""
        if self.leer(p.CLAVE_PRESUPUESTO) != pausa or candidatas & protegidas:
            self.error()
        self.autorizadas = set(candidatas)

    def retirar(self, k: str) -> None:
        """Borra exclusivamente una clave entera del plan comprobado.

        Raises:
            OSError: Si se simula un corte tras retirar una pieza.
        """
        if json.loads(self.leer(p.CLAVE_PRESUPUESTO)[0])["habilitado"]:
            self.error()
        self.autorizadas.remove(k)
        self.mapa.pop(CLAVE + k)
        self.borrados.append(k)
        if self.fallar == "retirada":
            raise OSError("corte")

    def error(self) -> None:
        """Detecta escrituras sin el cierre previo.

        Raises:
            AssertionError: Siempre.
        """
        raise AssertionError("El almacén seguía abierto")


class PruebaRotacion(unittest.TestCase):
    """Pruebas del procedimiento completo con proveedor en memoria."""

    def setUp(self) -> None:
        """Aísla las restauraciones y mantiene referencias y revisiones mutables."""
        self.s = Simulado()
        self.enterContext(patch.object(giro, "leer_referencia_exacta", side_effect=lambda _: self.s.ref))
        self.probar = self.enterContext(patch.object(giro, "comprobar", return_value=PLAN))

    def rotar(self) -> dict:
        """Ejecuta la rotación con un reloj detenido.

        Returns:
            Métricas agregadas y saneadas.
        """
        return giro.ejecutar(self.s, lambda: self.s.web, HOY)

    def test_solo_retira_renovables_no_alcanzables_o_lotes_doblemente_vencidos(self) -> None:
        """Se preservan copia activa, anterior, compartidos, reintentos, trazas y objetos sin dueño."""
        anterior = self.s.mapa.copy()
        resultado = self.rotar()
        self.assertEqual(self.s.borrados[0], INDICE)
        self.assertEqual(set(self.s.borrados), {INDICE, ANTIGUA, CADUCADO})
        self.assertEqual(self.s.leer(p.CLAVE_PUBLICACIONES)[0], NUEVOS)
        self.assertEqual(resultado["retirados"], 3)
        self.assertEqual(resultado["liberados"], 3064)
        self.assertEqual(anterior.keys() - self.s.mapa.keys(), {CLAVE + k for k in self.s.borrados})
        self.assertTrue(all(anterior[CLAVE + k] == self.s.mapa[CLAVE + k] for k in (TRAZA, AJENO, RECIENTE, REINTENTO)))
        _, usados, registro = p.saldo(self.s.leer(p.CLAVE_PRESUPUESTO)[0], LIMITE)
        self.assertGreater(usados, sum(o.tamano for o in self.s.mapa.values()))
        self.assertEqual(set(registro), FIJAS | {RECIENTE, REINTENTO})
        self.assertEqual(self.rotar()["retirados"], 0)

    def test_inventarios_de_producto_ya_sin_version_y_solo_con_registro(self) -> None:
        """Protege los seis inventarios migrados y las nuevas entregas que aún tienen lector."""
        activa = "generaciones/" + "a" * 64 + ".json"
        vieja = "generaciones/" + "b" * 64 + ".json"
        paquete = "artefactos/" + "c" * 64 + ".json"
        otro = "generaciones/" + "d" * 64 + ".json"
        sin_registro = "artefactos/" + "e" * 64 + ".json"
        for k in (activa, vieja, paquete, otro, sin_registro):
            self.s.mapa[CLAVE + k] = pieza(1000)
        self.s.piezas.update(dict.fromkeys((activa, vieja, paquete), 1000))
        self.s._cambiar(p.CLAVE_PRESUPUESTO, p.registro("a" * 64, LIMITE, 2_000_000, renovables=self.s.piezas))
        self.probar.return_value = replace(PLAN, inventarios=frozenset({activa, sin_registro}))
        self.rotar()
        self.assertIn(vieja, self.s.borrados)
        self.assertIn(paquete, self.s.borrados)
        for k in (activa, otro, sin_registro):
            self.assertIn(CLAVE + k, self.s.mapa)
        self.assertEqual(self.rotar()["retirados"], 0)

    def test_reanudacion_tras_respuesta_incierta(self) -> None:
        """Tanto una CAS como una retirada realizada pueden devolver una respuesta perdida."""
        for corte in (p.CLAVE_PRESUPUESTO, p.CLAVE_PUBLICACIONES, "retirada"):
            self.s = Simulado()
            self.s.fallar = corte
            with self.subTest(corte=corte), self.assertRaises(OSError):
                self.rotar()
            with self.assertRaises(p.SinCapacidad):
                p.saldo(self.s.leer(p.CLAVE_PRESUPUESTO)[0], LIMITE)
            self.s.fallar = ""
            self.rotar()
            self.assertCountEqual(self.s.borrados, [INDICE, CADUCADO, ANTIGUA])
            self.assertTrue(json.loads(self.s.leer(p.CLAVE_PRESUPUESTO)[0])["habilitado"])

    def _averia(self, corte: str) -> None:
        self.s = Simulado()
        self.s.fallar = corte
        self.s.mutar = 2 if corte == "lista" else 0
        if corte == "tamano":
            self.s.mapa[CLAVE + ANTIGUA] = pieza(1501)
        if corte == "sin-pieza":
            self.s.mapa.pop(CLAVE + COMPARTIDA)
        if corte == "sobrecoste":
            self.s.mapa["ajeno"] = pieza(LIMITE)

    def test_carrera_restauracion_incompleta_o_cambio_de_web_impiden_todos_los_borrados(self) -> None:
        """Ningún fallo de la verificación se interpreta como una lista vacía de archivos protegidos."""
        for corte in (
            "cas",
            "lista",
            "restaurar",
            "publica",
            "revision",
            "tamano",
            "vacio",
            "sin-pieza",
            "ajena",
            "sobrecoste",
        ):
            self._averia(corte)

            def verificar(*_args: object, c: str = corte) -> Alcance:
                if c == "restaurar":
                    raise OSError("sin espacio local")
                if c == "publica":
                    self.s.web = huella(6)
                if c == "revision":
                    self.s.ref = ({"version": 2}, '"otra"', b"{}")
                if c == "vacio":
                    return Alcance(NUEVOS, frozenset())
                if c == "ajena":
                    return Alcance(NUEVOS, FIJAS | {AJENO})
                return PLAN

            self.probar.side_effect = verificar
            with self.subTest(corte=corte), self.assertRaises((ValueError, OSError)):
                self.rotar()
            self.assertFalse(self.s.borrados, corte)

    def test_ensayo_solo_lectura_incluso_si_libera_espacio(self) -> None:
        """El ensayo y la ejecución exigen las mismas evidencias sin crear controles en el primero."""
        mapa, controles = self.s.mapa.copy(), self.s.controles.copy()
        giro.ensayar(self.s, lambda: self.s.web, HOY)
        self.probar.assert_called_once()
        self.assertEqual(self.s.mapa, mapa)
        self.assertEqual(self.s.controles, controles)
        self.assertFalse(self.s.borrados)
        self.assertEqual(self.rotar()["liberados"], 3064)

    def test_se_frena_ante_un_trabajo_pendiente_o_espacio_sin_reservar(self) -> None:
        """Un índice reciente sin cabecera puede necesitar datos que todavía no se han podido activar."""
        for nombre in (
            "trabajos/ilegible",
            trabajos._clave(solicitud(5)),
            trabajos._clave({**solicitud(4), "runId": "123"}),
            "externo",
            "sin-recibo",
        ):
            for paso in (giro.ensayar, giro.ejecutar):
                self.s = Simulado()
                if nombre == "sin-recibo":
                    self.s.mapa.pop(CLAVE + trabajos._clave(solicitud(4)))
                else:
                    self.s.mapa[CLAVE + nombre] = pieza(2_000_000 if nombre == "externo" else 10)
                with self.subTest(nombre=nombre, paso=paso.__name__), self.assertRaises((ValueError, OSError)):
                    paso(self.s, lambda: self.s.web, HOY)
                self.assertFalse(self.s.borrados)
                self.assertEqual(self.s.leer(p.CLAVE_PUBLICACIONES)[0], ASIENTOS)

    def test_el_lote_necesita_ocho_dias_completos_desde_ambas_fechas(self) -> None:
        """El último segundo conserva una entrada que aún permite reintentar."""
        t = HOY - timedelta(days=8)
        self.s.mapa[CLAVE + REINTENTO] = pieza(1500, t + timedelta(seconds=1))
        self.s.mapa[CLAVE + CADUCADO] = pieza(1500, t)
        self.rotar()
        self.assertNotIn(REINTENTO, self.s.borrados)
        self.assertIn(CADUCADO, self.s.borrados)
