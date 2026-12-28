"""Presupuesto mínimo del siguiente árbol de datos en el volumen donde trabaja el candidato."""

import errno
import os
import stat
import threading
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from contextvars import copy_context
from pathlib import Path

from plataforma_datos.orquestacion import diario_mantenimiento as diario
from plataforma_datos.orquestacion.configuracion_ejecutor_operativo import ConfiguracionEjecutorOperativo, _exigir

MARGEN_BYTES = 256 * 1024**2
INTERVALO_S = 30


def crear_directorio_job(configuracion: ConfiguracionEjecutorOperativo) -> Path:
    """Crea un directorio exclusivo de ejecución fuera de la raíz del código.

    Returns:
        Ruta del directorio nuevo.
    """
    for ruta in (configuracion.checkout, configuracion.directorio_trabajo):
        _exigir(stat.S_ISDIR(ruta.lstat().st_mode))
    checkout = configuracion.checkout.resolve()
    raiz = configuracion.directorio_trabajo.resolve()
    _exigir(not raiz.is_relative_to(checkout) and not checkout.is_relative_to(raiz))
    destino = raiz / f"run-{configuracion.run_id}-1"
    destino.mkdir()
    return destino


@contextmanager
def medir_minimo(directorio: Path, paso: str) -> Iterator[None]:
    """Deja medidas del volumen por fase, incluso si el supervisor se interrumpe antes del cierre."""
    inicial = os.statvfs(directorio)
    libres = inicial.f_bavail * inicial.f_frsize
    inodos = inicial.f_favail
    parar = threading.Event()

    def medir(estado: str) -> None:
        nonlocal libres, inodos
        medida = os.statvfs(directorio)
        libres = min(libres, medida.f_bavail * medida.f_frsize)
        inodos = min(inodos, medida.f_favail)
        diario.anotar("espacio-trabajo", estado, paso=paso, bytesLibres=libres, inodosLibres=inodos)

    def observar() -> None:
        while not parar.wait(INTERVALO_S):
            with suppress(OSError):
                medir("minimo-observado")

    with suppress(OSError):
        diario.anotar("espacio-trabajo", "inicio", paso=paso, bytesLibres=libres, inodosLibres=inodos)
    hilo = threading.Thread(target=copy_context().run, args=(observar,), daemon=True)
    hilo.start()
    try:
        yield
    finally:
        parar.set()
        hilo.join()
        with suppress(OSError):
            medir("minimo-observado")


def comprobar_espacio_de_trabajo(directorio: Path, bytes_datos: int, archivos: int, paso: str) -> None:
    """Registra los bloques e inodos disponibles y comprueba el mínimo para materializar otra copia.

    Raises:
        OSError: Si el siguiente árbol no cabe en el volumen.
    """
    volumen = os.statvfs(directorio)
    libres = volumen.f_bavail * volumen.f_frsize
    minimo = bytes_datos + archivos * (volumen.f_frsize - 1) + MARGEN_BYTES
    faltan_inodos = volumen.f_files > 0 and volumen.f_favail < archivos
    suficiente = libres >= minimo and not faltan_inodos
    diario.anotar(
        "espacio-trabajo",
        "disponible" if suficiente else "insuficiente",
        paso=paso,
        bytesLibres=libres,
        bytesMinimos=minimo,
        inodosLibres=volumen.f_favail,
        archivos=archivos,
    )
    if not suficiente:
        raise OSError(errno.ENOSPC, "Capacidad insuficiente para la siguiente copia de datos")
