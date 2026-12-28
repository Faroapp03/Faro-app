"""Cotas distintas para los archivos generales y los trozos compartidos de Cursos.

El empaquetado ya transfiere los trozos en bloques. Se verifican por separado
para que compartir capturas en disco no consuma las plazas de archivos normales.
El manifiesto, el tamaño total y la admisión del catálogo mantienen sus límites.
"""

import re
from collections.abc import Collection

from plataforma_datos.cursos import admision_catalogo, almacen_catalogo, trozos_catalogo
from plataforma_datos.orquestacion.archivos_de_generacion import _exigir

TROZOS = almacen_catalogo.RUTA.as_posix() + "/evidencias/trozos/"
TROZO = re.compile(re.escape(TROZOS) + r"([a-f0-9]{64})\.trozo")
MAX_BYTES_TROZOS = admision_catalogo.MAX_TOTAL_ENTRADAS


def encaja(nombres: Collection[str], limite: int) -> bool:
    """Reserva una cota por clase sin transferir el sobrante de una a otra.

    Returns:
        Si el inventario cabe antes de abrir o copiar los archivos.
    """
    if len(nombres) > 2 * limite:
        return False
    trozos = sum(1 for ruta in nombres if TROZO.fullmatch(ruta))
    return max(trozos, len(nombres) - trozos) <= limite


def comprobar(registros: list[dict], limite: int) -> None:
    """Revalida ambas cotas y exige que cada pieza se identifique por el SHA de sus bytes."""
    trozos = total = 0
    for registro in registros:
        pieza = TROZO.fullmatch(registro["ruta"])
        if pieza:
            trozos += 1
            _exigir(pieza[1] == registro["sha256"] and 0 < registro["bytes"] <= trozos_catalogo.MAX_TROZO)
            total += registro["bytes"]
            _exigir(total <= MAX_BYTES_TROZOS)
    _exigir(max(trozos, len(registros) - trozos) <= limite)
