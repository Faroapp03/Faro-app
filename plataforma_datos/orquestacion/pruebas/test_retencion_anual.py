"""Regresión de un año sintético con retrasos, rechazos y un mismo bloque compartido.

Las cantidades son cargas fijas de prueba. Se ensayan los límites y los relevos,
sin estimar el crecimiento de las fuentes ni el consumo futuro de una cuenta.
"""

import io
import unittest
from contextlib import redirect_stderr
from datetime import timedelta
from unittest.mock import patch

from plataforma_datos.orquestacion import almacen_trabajos as trabajos
from plataforma_datos.orquestacion import presupuesto_almacen as presupuesto
from plataforma_datos.orquestacion import publicaciones_almacen as publicaciones
from plataforma_datos.orquestacion import rotacion_almacen as giro
from plataforma_datos.orquestacion.pruebas import test_publicaciones_almacen as casos
from plataforma_datos.orquestacion.pruebas import test_rotacion_almacen as dobles
from plataforma_datos.orquestacion.restauracion_rotacion import Alcance

DIAS = 365
RETARDO = 11
RECHAZO = 17
INTERMEDIAS = 8
MAX_PRODUCTOS = 5
COMUN = dobles.COMPARTIDA
PRESUPUESTO = presupuesto.CLAVE_PRESUPUESTO
PUBLICACIONES = presupuesto.CLAVE_PUBLICACIONES
PREFIJO = dobles.CLAVE


def _objetos(n: int) -> dict[str, int]:
    huella = casos.generacion(n)["sha256Manifiesto"]
    return {
        f"productos/blobs/{huella}": 210_000_000,
        f"generaciones/{huella}.json": 4_000_000,
        f"agrupaciones/v2/generaciones/{huella}.sha256": 64,
    }


class PruebaUnAno(unittest.TestCase):
    """El planificador, la reserva condicional, las fechas y el registro de versiones son reales."""

    def setUp(self) -> None:
        """Aísla el reloj, las lecturas del proveedor y la pesada restauración del contenido."""
        self.s = dobles.Simulado()
        self.s.mapa = {
            k: v for k, v in self.s.mapa.items() if k in {PREFIJO + trabajos.REFERENCIA, PREFIJO + PUBLICACIONES}
        }
        self.s.mapa["externo/previo"] = dobles.pieza(4_000_000_000)
        self.s._cambiar(PRESUPUESTO, presupuesto.registro("a" * 64, self.s.limite, 4_001_000_000))
        self.ahora = dobles.HOY
        self.fichas = {}
        self.visible = 2
        self.enterContext(patch.object(giro, "leer_referencia_exacta", side_effect=lambda _: self.s.ref))
        self.enterContext(patch.object(giro, "comprobar", side_effect=self._alcance))
        self._subir(COMUN, 750_000_000)
        for n in range(1, 4):
            self._crear(n, valido=True)

    def _subir(self, k: str, peso: int) -> None:
        self.assertNotIn(PREFIJO + k, self.s.mapa)
        presupuesto.reservar(
            self.s.limite,
            peso,
            lambda: self.s.leer(PRESUPUESTO),
            lambda datos, tag: self.s.cambiar(PRESUPUESTO, datos, tag),
            clave=k,
        )
        self.s.mapa[PREFIJO + k] = dobles.pieza(peso, self.ahora)

    def _crear(self, n: int, *, valido: bool) -> None:
        nuevo = casos.trabajo(n, valido=valido)
        if self.fichas:
            nuevo.descriptor["ultimaValidadaAnterior"] = self.s.ref[0]["ultimaValidada"]
        self.fichas[n] = nuevo
        for nombre, peso in _objetos(n).items():
            self._subir(nombre, peso)
        self._subir(trabajos._clave(casos.solicitud(n)), 200_000)
        self.s.ref = (nuevo.referencia(), '"ref"', b"{}")

    def _alcance(self, _cuenta: object, control: bytes, ref: dict, publica: str) -> Alcance:
        relevo = publicaciones.relevar(
            publicaciones.decodificar(control), ref, publica, lambda t: self.fichas[t["revisionReserva"]]
        )
        vivos = {COMUN}
        for puesto in publicaciones.PUESTOS:
            vivos.update(_objetos(relevo[puesto]["revisionReserva"]))
        self.assertTrue(all(PREFIJO + k in self.s.mapa for k in vivos))
        indices = frozenset(k for k in vivos if k.startswith("generaciones/"))
        return Alcance(publicaciones.codificar(relevo), frozenset(vivos - indices), indices)

    def test_365_ciclos_con_retrasos_rechazos_y_reintentos(self) -> None:
        """Se preservan los justificantes y las entregas necesarias y no se acumulan productos caducados."""
        avisos = self.enterContext(redirect_stderr(io.StringIO()))
        anterior, actual, validada = 1, 2, 3
        maximo = 0
        for n in range(4, 4 + DIAS):
            self.ahora += timedelta(days=1)
            giro.ejecutar(self.s, lambda: casos.huella(self.visible), self.ahora)
            self._subir(f"lotes/{self.ahora.date()}/blobs/{n:064x}", 9_000_000)
            valido = bool(n % RECHAZO)
            self._crear(n, valido=valido)
            esperadas = {actual, anterior, validada, n - 1, n}
            if valido:
                validada = n
            if valido and n % RETARDO:
                anterior, actual = actual, n
                self.visible = n
            _, importe, renovables = presupuesto.saldo(self.s.leer(PRESUPUESTO)[0], self.s.limite)
            self.assertLessEqual(sum(f.tamano for f in self.s.mapa.values()), importe)
            self.assertLessEqual(importe, self.s.limite)
            self.assertLessEqual(sum(k.startswith("lotes/") for k in renovables), INTERMEDIAS)
            esperados = {k for i in esperadas for k in _objetos(i)} | {COMUN}
            self.assertEqual({k for k in renovables if not k.startswith("lotes/")}, esperados)
            maximo = max(maximo, len(esperadas))
        self.assertEqual(maximo, MAX_PRODUCTOS)
        self.assertIn("::warning", avisos.getvalue())
        self.assertIn("externo/previo", self.s.mapa)
        for n in self.fichas:
            self.assertIn(PREFIJO + trabajos._clave(casos.solicitud(n)), self.s.mapa)
        self.assertEqual(len(set(self.s.borrados)), len(self.s.borrados))
        self.assertGreater(len(self.s.borrados), DIAS)

    def test_sin_espacio_para_la_candidata_no_se_rebaja_la_proteccion(self) -> None:
        """Ante la escasez no se sacrifica ninguna copia válida ni se abren huecos a la fuerza."""
        self.enterContext(redirect_stderr(io.StringIO()))
        self._crear(4, valido=False)
        giro.ejecutar(self.s, lambda: casos.huella(self.visible), self.ahora)
        _, inicial, registro = presupuesto.saldo(self.s.leer(PRESUPUESTO)[0], self.s.limite)
        self.assertEqual(registro.keys(), {k for i in range(1, 5) for k in _objetos(i)} | {COMUN})
        self._subir("externo/aporte", self.s.limite - inicial - 1024)
        control = self.s.leer(PRESUPUESTO)
        with self.assertRaises(presupuesto.SinCapacidad):
            self._crear(5, valido=True)
        self.assertEqual(self.s.leer(PRESUPUESTO), control)
        self.assertEqual(self.s.borrados, [])
        self.assertEqual(self.s.ref[0]["revisionReserva"], 4)
        self.assertTrue(all(PREFIJO + k in self.s.mapa for k in registro))
