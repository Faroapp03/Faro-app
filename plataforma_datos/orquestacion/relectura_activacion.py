"""Reanuda desde la autoridad tras una respuesta HTTP temporal de la propia ruta de activación."""

import time
from collections.abc import Callable
from typing import Any

from plataforma_datos.orquestacion import diario_mantenimiento as diario
from plataforma_datos.orquestacion.errores_mantenimiento import ActivacionNoDisponible

PAUSAS_S = (5, 15)
MARGEN_S = 15 * 60


def reanudar(procesar: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    """Descarta la vista local. Cada pasada reconstruye trabajo, permisos y evidencias.

    Returns:
        El resultado acreditado de la activación.

    Raises:
        ActivacionNoDisponible: Si la autoridad sigue en fallo o ya no queda margen.
    """
    limite = time.monotonic() + MARGEN_S
    for intento, pausa in enumerate(PAUSAS_S, start=2):
        try:
            return procesar()
        except ActivacionNoDisponible:
            if time.monotonic() + pausa >= limite:
                raise
            diario.anotar(
                "activacion", "reintento", causa="autoridad-no-disponible", intento=intento, esperaSegundos=pausa
            )
            time.sleep(pausa)
            if time.monotonic() >= limite:
                raise
    return procesar()
