"""Comprobaciones del mínimo de disco y del diario antes de materializar datos."""

import errno
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from plataforma_datos.orquestacion import espacio_de_trabajo as espacio


class PruebaEspacioDeTrabajo(unittest.TestCase):
    """Un volumen que aún tiene bytes puede haber agotado los inodos."""

    def test_el_muestreo_conserva_el_diario_del_trabajo_y_el_error_original(self) -> None:
        """La medida periódica se emite aunque la fase termine después por un fallo.

        Raises:
            ValueError: El fallo simulado que debe recibir el llamador.
        """
        medida = threading.Event()
        estados = []

        def observar(_fase: str, estado: str, **datos: object) -> None:
            if espacio.diario.activo() and datos["paso"] == "exportar-generacion":
                estados.append(estado)
                if estado == "minimo-observado":
                    medida.set()

        with (
            espacio.diario.abrir(Path("diario-simulado"), {}, consola=False),
            patch.object(espacio.diario, "anotar", side_effect=observar),
            patch.object(espacio, "INTERVALO_S", 0.01),
            self.assertRaisesRegex(ValueError, "fallo de exportación"),
            espacio.medir_minimo(Path.cwd(), "exportar-generacion"),
        ):
            self.assertTrue(medida.wait(3))
            raise ValueError("fallo de exportación")
        self.assertEqual(estados[0], "inicio")
        self.assertGreaterEqual(estados.count("minimo-observado"), 2)

    def test_comprueba_el_volumen_real_y_conserva_el_margen(self) -> None:
        """La capacidad insuficiente se registra antes del fallo e identifica el paso."""
        ruta = Path("volumen")
        for bloques, inodos, suficiente in ((10**6, 100, True), (10**6, 1, False), (1, 100, False)):
            with self.subTest(bloques=bloques, inodos=inodos):
                sistema = SimpleNamespace(f_frsize=4096, f_bavail=bloques, f_files=1024, f_favail=inodos)
                with (
                    patch.object(espacio.os, "statvfs", return_value=sistema) as datos,
                    patch.object(espacio.diario, "anotar") as anotar,
                ):
                    if suficiente:
                        espacio.comprobar_espacio_de_trabajo(ruta, 1024, 2, "prueba")
                    else:
                        with self.assertRaises(OSError) as fallo:
                            espacio.comprobar_espacio_de_trabajo(ruta, 1024, 2, "prueba")
                        self.assertEqual(fallo.exception.errno, errno.ENOSPC)
                    datos.assert_called_once_with(ruta)
                    self.assertEqual(anotar.call_args.args[1], "disponible" if suficiente else "insuficiente")
                    self.assertEqual(anotar.call_args.kwargs["inodosLibres"], inodos)
