"""Presupuesto compartido del almacén privado para instalaciones con un límite explícito.

La instalación fija una cota inicial con el inventario completo y todos los escritores parados.
Solo una actualización condicional confirmada concede el derecho a subir un objeto. El coste de
una operación fallida, incierta o repetida se conserva hasta el próximo recuento en exclusiva.
"""

import json
import re
from collections.abc import Callable
from datetime import date

CLAVE_PRESUPUESTO = "capacidad/v1/reserva.json"
CLAVE_PUBLICACIONES = "capacidad/v1/publicaciones.json"
MAX_PUBLICACIONES = 8192
MAX_REGISTRO = 96 * 1024
RENOVABLE = re.compile(
    r"(?:(?:productos|lotes/([0-9]{4}-[0-9]{2}-[0-9]{2}))/blobs/[0-9a-f]{64}"
    r"|(?:generaciones|artefactos)/[0-9a-f]{64}\.json"
    r"|agrupaciones/(?:v1/(?:generaciones|artefactos)|v2/generaciones)/[0-9a-f]{64}\.sha256)"
)
MAX_CAPACIDAD = 6_000_000_000
MARGEN_OBJETO = 512
INTENTOS = 4
ERROR = "No se ha podido reservar espacio en el almacén. Se conserva la última publicación."


class SinCapacidad(OSError):
    """El almacén carece de margen acreditado para autorizar la escritura."""


def _exigir(condicion: bool) -> None:
    if not condicion:
        raise SinCapacidad(ERROR)


def renovable(clave: str) -> bool:
    """Distingue los objetos con relevo de los justificantes que deben sobrevivir.

    Returns:
        Si el escritor puede declarar la pieza como sustituible.
    """
    marca = RENOVABLE.fullmatch(clave) if type(clave) is str else None
    if not marca:
        return False
    dia = marca.group(1)
    if dia is None:
        return True
    try:
        return date.fromisoformat(dia).isoformat() == dia
    except ValueError:
        return False


def registro(
    corte: str, limite: int, reservados: int, *, habilitado: bool = True, renovables: dict[str, int] | None = None
) -> bytes:
    """Codifica un saldo referido a un único inventario inicial.

    Returns:
        Representación canónica, sin nombres ni datos de los objetos guardados.
    """
    _exigir(isinstance(corte, str) and re.fullmatch("[0-9a-f]{64}", corte) is not None)
    _exigir(type(limite) is int and MAX_REGISTRO <= limite <= MAX_CAPACIDAD)
    _exigir(type(reservados) is int and MAX_REGISTRO <= reservados <= limite)
    _exigir(type(habilitado) is bool)
    piezas = {} if renovables is None else renovables
    _exigir(type(piezas) is dict)
    _exigir(all(renovable(k) and type(n) is int and 0 < n <= limite for k, n in piezas.items()))
    _exigir(sum(piezas.values()) <= reservados)
    datos = {
        "version": 1,
        "corte": corte,
        "limite": limite,
        "reservados": reservados,
        "habilitado": habilitado,
        "renovables": piezas,
    }
    cuerpo = json.dumps(datos, sort_keys=True, separators=(",", ":")).encode("ascii")
    _exigir(len(cuerpo) <= MAX_REGISTRO)
    return cuerpo


def saldo(contenido: bytes, limite: int, *, habilitado: bool = True) -> tuple[str, int, dict[str, int]]:
    """Exige un registro canónico para el estado y la instalación que solicita el lector.

    Returns:
        Referencia del inventario, bytes comprometidos y objetos renovables.

    Raises:
        SinCapacidad: Si falta alguna garantía del presupuesto.
    """
    _exigir(type(contenido) is bytes and 0 < len(contenido) <= MAX_REGISTRO)
    try:
        datos = json.loads(contenido)
        corte, usados, piezas = datos["corte"], datos["reservados"], datos["renovables"]
    except (ValueError, KeyError, TypeError, RecursionError):
        raise SinCapacidad(ERROR) from None
    _exigir(contenido == registro(corte, limite, usados, habilitado=habilitado, renovables=piezas))
    return corte, usados, piezas


def reservar(
    limite: int,
    tamano: int,
    leer: Callable[[], tuple[bytes, str] | None],
    guardar: Callable[[bytes, str], bool],
    *,
    clave: str = "",
) -> None:
    """Reserva bytes antes de enviar el cuerpo, con comparación de revisión entre escritores.

    Raises:
        SinCapacidad: Si falta el saldo, está detenido, no basta o persiste la contención.
    """
    _exigir(type(tamano) is int and 0 <= tamano <= MAX_CAPACIDAD)
    for _ in range(INTENTOS):
        lectura = leer()
        if lectura is None:
            raise SinCapacidad(ERROR)
        contenido, revision = lectura
        corte, usados, piezas = saldo(contenido, limite)
        if renovable(clave):
            _exigir(piezas.setdefault(clave, tamano) == tamano)
        nuevo = registro(corte, limite, usados + tamano + MARGEN_OBJETO, renovables=piezas)
        if guardar(nuevo, revision) is True:
            return
    raise SinCapacidad(ERROR)
