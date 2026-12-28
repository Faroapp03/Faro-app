"""Separa los datos con caducidad de los justificantes, incluso cuando sus bytes coinciden."""

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import date

_ZONA = ContextVar("espacio_de_contenidos_faro", default="")
PRODUCTOS = "productos/"


@contextmanager
def producto() -> Iterator[None]:
    """Agrupa los contenidos compartidos por las generaciones y las distribuciones.

    Yields:
        Un ámbito por tarea que deja los controles y las trazas en su espacio habitual.
    """
    testigo = _ZONA.set(PRODUCTOS)
    try:
        yield
    finally:
        _ZONA.reset(testigo)


@contextmanager
def lote(dia: str) -> Iterator[None]:
    """Mantiene cada lote de reanudación en el día UTC que figura en su identidad.

    Yields:
        Ámbito exclusivo de los cuerpos del lote, también durante su recuperación.

    Raises:
        ValueError: Si el día no es una fecha canónica.
    """
    if not isinstance(dia, str) or date.fromisoformat(dia).isoformat() != dia:
        raise ValueError("Fecha del lote no canónica.")
    testigo = _ZONA.set(f"lotes/{dia}/")
    try:
        yield
    finally:
        _ZONA.reset(testigo)


def fisica(clave: str) -> str:
    """Traduce una clave de contenido según su uso.

    Returns:
        La clave relativa al espacio de la instalación.
    """
    return _ZONA.get() + clave if clave.startswith("blobs/") else clave


def logica(ruta: str) -> str:
    """Exige la misma traducción para la petición del SDK y la operación original.

    Returns:
        Clave que debe pasar a continuación por la lista de formatos permitidos.

    Raises:
        ValueError: Si la ruta pertenece a otro ámbito.
    """
    prefijo = _ZONA.get()
    candidata = ruta.removeprefix(prefijo)
    if fisica(candidata) != ruta:
        raise ValueError("Ámbito de datos incoherente.")
    return candidata
