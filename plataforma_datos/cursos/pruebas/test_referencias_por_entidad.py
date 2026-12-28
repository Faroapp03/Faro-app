"""Cobertura y orden de las pruebas privadas de la entrega de Cursos."""

import sqlite3
import unittest
from unittest.mock import patch

from plataforma_datos.cursos import entrega_catalogo as entrega
from plataforma_datos.cursos.contrato_entrega_catalogo import ErrorEntregaCatalogo


class ReferenciasPorEntidadTest(unittest.TestCase):
    """Prueba los límites de cada lista, el de la admisión y los bytes del conjunto por separado."""

    def setUp(self) -> None:
        """Crea un origen mínimo que también permite simular la corrupción de un vínculo."""
        self.con = sqlite3.connect(":memory:")
        self.addCleanup(self.con.close)
        self.con.row_factory = sqlite3.Row
        self.con.executescript(
            """
            CREATE TABLE evidencias (id INTEGER PRIMARY KEY, url TEXT, capturado_utc TEXT, sha256 TEXT);
            CREATE TABLE vinculos_evidencia (
              id INTEGER PRIMARY KEY, evidencia_id INTEGER, programa_id TEXT, edicion_id TEXT
            );
            INSERT INTO vinculos_evidencia VALUES (1, 2, 'x', NULL), (2, 1, 'x', NULL),
                                                 (3, 1, NULL, 'x'), (4, 2, NULL, 'x');
            """
        )
        self.con.executemany(
            "INSERT INTO evidencias VALUES (?, ?, ?, ?)",
            [(j, f"https://ejemplo.invalid/{j}", "2026-01-01T00:00:00Z", str(j) * 64) for j in (1, 2, 3)],
        )

    def test_limite_por_lista_conserva_alcance_orden_y_naturaleza(self) -> None:
        """El mismo ID de programa y edición forma dos listas distintas sin mezclar naturalezas."""
        clave = ("x", "https://ejemplo.invalid/1", "1" * 64, "2026-01-01T00:00:00Z")
        tipo = {"naturaleza_fecha": "recepcion_conservada", "naturaleza_documento": "no_acreditada"}
        with patch.object(entrega.contrato, "MAX_FILAS", 2):
            referencias = entrega._referencias(self.con, {clave: tipo})
        self.assertEqual(set(referencias), {"programa:x", "edicion:x"})
        for grupo in referencias.values():
            self.assertEqual([r["sha256"] for r in grupo], ["1" * 64, "2" * 64])
        self.assertEqual(referencias["programa:x"][0]["naturaleza_fecha"], "recepcion_conservada")
        self.assertEqual(referencias["edicion:x"][0]["naturaleza_fecha"], "no_acreditada")

    def test_se_aplica_la_cota_individual_y_la_global(self) -> None:
        """La distribución por entidades no permite rebasar los presupuestos de la entrega."""
        with patch.object(entrega, "MAX_VINCULOS_ADMITIDOS", 3), self.assertRaises(ErrorEntregaCatalogo):
            entrega._referencias(self.con, {})
        with patch.object(entrega, "MAX_LINAJE", 50), self.assertRaises(ErrorEntregaCatalogo):
            entrega._referencias(self.con, {})
        self.con.execute("INSERT INTO vinculos_evidencia VALUES (5, 3, 'x', NULL)")
        with patch.object(entrega.contrato, "MAX_FILAS", 2), self.assertRaises(ErrorEntregaCatalogo):
            entrega._referencias(self.con, {})

    def test_no_desaparecen_vinculos_inconsistentes(self) -> None:
        """Sin evidencia, con dos dominios o sin dominio se impide la proyección completa."""
        for vinculo in ((9, "a", None), (1, "b", "c"), (1, None, None)):
            with self.subTest(vinculo=vinculo):
                self.con.execute("SAVEPOINT dato")
                self.con.execute("INSERT INTO vinculos_evidencia VALUES (5, ?, ?, ?)", vinculo)
                with self.assertRaises(ErrorEntregaCatalogo):
                    entrega._referencias(self.con, {})
                self.con.execute("ROLLBACK TO dato")
                self.con.execute("RELEASE dato")
