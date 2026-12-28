"""Indicadores previos a una cota local o de la cuenta sin exponer claves ni rutas."""

import io
import unittest
from contextlib import redirect_stderr

from plataforma_datos.cursos import admision_catalogo
from plataforma_datos.orquestacion import vigilancia_almacen as vigilancia
from plataforma_datos.orquestacion.archivos_de_generacion import MAX_ARCHIVOS


class PruebaAvisos(unittest.TestCase):
    """Pruebas del margen y de la separación entre las distintas cotas."""

    def test_control_indice_procedencia_y_trozos_compartidos(self) -> None:
        """Replica el presupuesto de admisión con una pieza compartida y una prueba con dos papeles."""
        filas = {
            "catalogo.sqlite3": 100,
            "validacion.json": 50,
            "control-catalogo.json": 15,
            "trozos/a.trozo": 10,
            "x": 5,
            "y": 3,
        }
        control = {
            "archivos_conservados": [{"archivo": "x"}, {"archivo": "y"}],
            "procedencia": {"control-a": {"archivo": "x"}},
        }
        usados = vigilancia.medir_catalogo(filas, control)
        self.assertEqual(usados["pruebas del catálogo"], (53, admision_catalogo.MAX_TOTAL_ENTRADAS))
        self.assertEqual(usados["base del catálogo"], (100, admision_catalogo.MAX_SQLITE))
        self.assertEqual(usados["referencias del catálogo"][0], 2)

    def test_cruce_de_umbrales_independientes_sin_imprimir_detalles(self) -> None:
        """El aviso solo nombra la cota, nunca los valores que llegan de los documentos."""
        with redirect_stderr(io.StringIO()) as salida:
            vigilancia.avisar({"archivos": (MAX_ARCHIVOS // 2, MAX_ARCHIVOS)})
            vigilancia.margen(500_000_000, 20_000)
            self.assertEqual(salida.getvalue(), "")
            vigilancia.margen(349_999_999, 20_000)
            vigilancia.margen(500_000_000, 85_000)
            vigilancia.avisar({"archivos": (3, 4)})
        mensaje = salida.getvalue()
        self.assertEqual(mensaje.count("::warning"), 3)
        self.assertIn("archivos", mensaje)
        self.assertIn("75 %", mensaje)
        self.assertNotIn("349999999", mensaje)
