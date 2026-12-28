"""El diagnóstico de la activación solo permite valores enumerados."""

import io
import unittest
from contextlib import redirect_stderr, redirect_stdout

from plataforma_datos.orquestacion.adaptador_versiones import _informar_fallo


class PruebasDiagnosticoWrangler(unittest.TestCase):
    """Comprueba el límite entre el adaptador y el registro público."""

    def test_solo_marca_acotada(self) -> None:
        """Las marcas completas salen por stderr y el protocolo JSON queda intacto."""
        salida, errores = io.StringIO(), io.StringIO()
        with redirect_stdout(salida), redirect_stderr(errores):
            for marca in ("rutas GET 403 http", "versiones POST 503 http", "entorno GET 0 plazo"):
                _informar_fallo(f"wrangler {marca}\n")
        self.assertEqual(salida.getvalue(), "")
        self.assertEqual(
            errores.getvalue(),
            "Wrangler, fallo observado rutas GET 403 http\n"
            "Wrangler, fallo observado versiones POST 503 http\n"
            "Wrangler, fallo observado entorno GET 0 plazo\n",
        )

    def test_descarta_otros_datos(self) -> None:
        """Un fragmento válido dentro de otra salida sigue siendo una salida no válida."""
        base = "wrangler rutas GET 403 http\n"
        errores = io.StringIO()
        with redirect_stderr(errores):
            for valor in (
                "otro\n" + base,
                base + "::error::",
                base + base,
                base.replace("403", "200"),
                base.replace("GET", "PATCH"),
                base.replace("rutas", "otro"),
                base.replace("http", "dns"),
                base.replace("403", "４０３"),
                base.replace("403", "0"),
                base.replace(" ", "\r"),
            ):
                _informar_fallo(valor)
        self.assertEqual(errores.getvalue(), "")
