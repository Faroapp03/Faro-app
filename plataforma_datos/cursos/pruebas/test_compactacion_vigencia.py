"""La reorganización física solo puede cambiar el modo de guardar datos repetidos."""

import hashlib
import os
import sqlite3
import unittest
from contextlib import closing
from types import SimpleNamespace
from unittest.mock import patch

from plataforma_datos.comun.entrada_salida import sha256
from plataforma_datos.cursos import auditoria_snapshot_catalogo as auditoria
from plataforma_datos.cursos import compactacion_vigencia as compactacion
from plataforma_datos.cursos import contenidos_vigencia, registro_vigencia
from plataforma_datos.cursos.pruebas import test_registro_vigencia_deduplicado as casos


class ReorganizacionPruebas(unittest.TestCase):
    """Produce recepciones distintas de la misma unidad sin consultar la red."""

    def setUp(self) -> None:
        """Prepara únicamente el catálogo sintético propio."""
        self.caso = casos.VigenciaDeduplicadaPruebas()
        self.caso.setUp()
        self.addCleanup(self.caso.doCleanups)
        self.ruta = self.caso.base.resolve(strict=True)
        self.observaciones = []
        self._agregar(0)
        self._agregar(1)
        self.enterContext(patch.object(compactacion, "MIN_BYTES", 1))
        self.enterContext(patch.object(compactacion, "MIN_CAPTURAS", 1))
        self.enterContext(patch.object(compactacion, "BYTES_POR_CAPTURA", 10**9))
        # La rama de reescritura se ensaya justo en el mínimo, con independencia del disco del equipo.
        self.minimo_libre = 3 * compactacion.admision.MAX_SQLITE
        self.enterContext(
            patch.object(compactacion.shutil, "disk_usage", return_value=SimpleNamespace(free=self.minimo_libre))
        )

    def _agregar(self, dia: int) -> None:
        muestra = self.caso.captura(dia, cerrada=dia % 2 == 1)
        for captura in muestra["evidencias"]:
            captura["sha256"] = hashlib.sha256(f"captura-{dia}".encode()).hexdigest()
        self.observaciones.append(muestra)
        registro_vigencia.registrar_evaluacion(self.ruta, self.caso.solicitud(dia, self.observaciones))

    def _actual(self) -> tuple:
        return (sha256(self.ruta), self.ruta.stat().st_ino, self.ruta.stat().st_mtime_ns)

    def _reorganizar(self) -> bool:
        return compactacion.reorganizar_copia(self.ruta, sha256(self.ruta))

    def _comprobar_ausencia_de_temporales(self) -> None:
        self.assertEqual(list(self.ruta.parent.iterdir()), [self.ruta])

    def test_historia_sellos_y_siguiente_consulta_sobre_la_copia(self) -> None:
        """La consulta y las revisiones públicas siguen intactas y se puede seguir evaluando."""
        for dia in range(2, 42):
            self._agregar(dia)
        original = self.ruta.stat().st_size
        cobertura = auditoria.auditar(self.ruta)
        ediciones = registro_vigencia.listar_ediciones(self.ruta)
        historial = registro_vigencia.consultar_edicion(self.ruta, "edicion-1")
        self.assertTrue(self._reorganizar())
        self.assertLess(self.ruta.stat().st_size, original)
        self.assertEqual(auditoria.auditar(self.ruta), cobertura)
        self.assertEqual(registro_vigencia.listar_ediciones(self.ruta), ediciones)
        self.assertEqual(registro_vigencia.consultar_edicion(self.ruta, "edicion-1"), historial)
        estable = self._actual()
        self.assertFalse(self._reorganizar())
        self.assertEqual(self._actual(), estable)
        self._agregar(42)
        self.assertEqual(auditoria.auditar(self.ruta)["evaluaciones_vigencia"], 43)
        self._comprobar_ausencia_de_temporales()

    def test_corte_durante_reescritura_y_diferencia_al_releer(self) -> None:
        """Un proceso interrumpido y una lectura distinta dejan el original utilizable."""
        original = self._actual()
        with (
            patch.object(contenidos_vigencia, "codificar", side_effect=InterruptedError),
            self.assertRaises(InterruptedError),
        ):
            self._reorganizar()
        self.assertEqual(original, self._actual())
        with (
            patch.object(
                contenidos_vigencia,
                "codificar",
                return_value={"raiz": ["p", 0], "variables": [True], "formato_contenido": 1},
            ),
            self.assertRaises(ValueError),
        ):
            self._reorganizar()
        self.assertEqual(original, self._actual())
        self._comprobar_ausencia_de_temporales()

    def test_sin_espacio_o_sin_ahorro_no_se_sustituye(self) -> None:
        """El umbral de beneficio y el espacio disponible son independientes."""
        original = self._actual()
        for libre in (0, self.minimo_libre - 1):
            with (
                self.subTest(libre=libre),
                patch.object(compactacion.shutil, "disk_usage", return_value=SimpleNamespace(free=libre)),
            ):
                self.assertFalse(self._reorganizar())
        with patch.object(compactacion, "AHORRO_MINIMO", 100):
            self.assertFalse(self._reorganizar())
        with patch.object(compactacion, "MIN_BYTES", 10**9):
            self.assertFalse(self._reorganizar())
        self.assertEqual(original, self._actual())
        self._comprobar_ausencia_de_temporales()

    def test_huella_cierre_y_enlaces_antes_de_escribir(self) -> None:
        """Rechaza un origen sustituido, con un diario pendiente o compartido."""
        original = self._actual()
        with self.assertRaises(ValueError):
            compactacion.reorganizar_copia(self.ruta, "a" * 64)
        lateral = self.ruta.with_name(self.ruta.name + "-journal")
        lateral.touch()
        with self.assertRaises(ValueError):
            self._reorganizar()
        lateral.unlink()
        otro = self.ruta.with_name("enlace")
        otro.symlink_to(self.ruta)
        with self.assertRaises(ValueError):
            compactacion.reorganizar_copia(otro, original[0])
        otro.unlink()
        os.link(self.ruta, otro)
        with self.assertRaises(ValueError):
            self._reorganizar()
        self.assertEqual(original, self._actual())

    def test_nodo_sin_dueno_queda_intacto(self) -> None:
        """Una parte no reconocida impide el reemplazo aunque se ahorren páginas."""
        with closing(sqlite3.connect(self.ruta)) as conexion, conexion:
            contenidos_vigencia.codificar(conexion, {"otro": "irrepetible"}, identidades=set())
        original = self._actual()
        self.assertFalse(self._reorganizar())
        self.assertEqual(original, self._actual())
        self._comprobar_ausencia_de_temporales()

    def test_no_resellar_registro_manipulado(self) -> None:
        """La huella de cada registro físico se comprueba antes de generar la nueva."""
        with closing(sqlite3.connect(self.ruta)) as conexion, conexion:
            conexion.execute("UPDATE observaciones_vigencia SET huella_fisica=?", ("1" * 64,))
        original = self._actual()
        with self.assertRaises(ValueError):
            self._reorganizar()
        self.assertEqual(original, self._actual())
        self._comprobar_ausencia_de_temporales()
