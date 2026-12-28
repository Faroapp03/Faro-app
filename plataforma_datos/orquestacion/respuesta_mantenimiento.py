"""Decodificación estricta de las respuestas de mantenimiento, con límites de tiempo y tamaño."""

import json
import re
import time
from dataclasses import dataclass
from http import HTTPStatus
from typing import Any

from urllib3.response import HTTPResponse

from plataforma_datos.orquestacion import diagnostico_manifiesto as diagnostico
from plataforma_datos.orquestacion import transporte_mantenimiento as transporte
from plataforma_datos.orquestacion.errores_mantenimiento import (
    ErrorMantenimiento,
    RechazoDelServidor,
    ServidorSinRespuesta,
)
from plataforma_datos.orquestacion.lectura_manifiesto_publico import TAM_BLOQUE

MAX_DIGITOS_LONGITUD = 10
TIPO_JSON = re.compile(r"application/json(?:;\s*charset=utf-8)?", re.IGNORECASE)
ERROR_GENERICO = "No se ha confirmado la operación de mantenimiento."


@dataclass(frozen=True)
class LimitesRespuesta:
    """Límite de bytes, plazo absoluto y tiempo máximo por bloque."""

    bytes_maximos: int
    plazo: float
    lectura_s: float


class ConflictoReserva(RechazoDelServidor):
    """El 409 de la sonda es ambiguo y exige una comprobación independiente de la versión."""


def exigir(condicion: bool) -> None:
    """Rechaza una respuesta fuera del contrato.

    Raises:
        ErrorMantenimiento: Si no se acredita la condición.
    """
    if not condicion:
        raise ErrorMantenimiento(ERROR_GENERICO)


def restante(plazo: float) -> float:
    """Exige un plazo vigente.

    Returns:
        Segundos de espera disponibles.

    Raises:
        ServidorSinRespuesta: Si se agotó el plazo.
    """
    disponible = plazo - time.monotonic()
    if disponible <= 0:
        raise ServidorSinRespuesta(ERROR_GENERICO)
    return disponible


def _pares(pares: list[tuple[str, Any]]) -> dict[str, Any]:
    resultado = {}
    for clave, valor in pares:
        exigir(clave not in resultado)
        resultado[clave] = valor
    return resultado


def _constante_invalida(_valor: str) -> None:
    raise ErrorMantenimiento(ERROR_GENERICO)


def json_cerrado(cuerpo: bytes) -> dict[str, Any]:
    """Admite solo objetos JSON sin claves repetidas ni constantes no finitas.

    Returns:
        Objeto decodificado.
    """
    valor = json.loads(cuerpo.decode("utf-8"), object_pairs_hook=_pares, parse_constant=_constante_invalida)
    exigir(isinstance(valor, dict))
    return valor


def leer_respuesta(
    respuesta: HTTPResponse,
    limites: LimitesRespuesta,
    servicio: str,
    *,
    manifiesto: bool,
    reserva: bool,
) -> dict[str, Any]:
    """Aplica los mismos límites al cuerpo del conflicto que a una respuesta correcta.

    Returns:
        Respuesta JSON de una petición confirmada por HTTP 200.

    Raises:
        ServidorSinRespuesta: Si el servicio no respondió a tiempo o devolvió un 5xx.
        ConflictoReserva: Si la sonda devolvió exactamente el conflicto del receptor de reserva.
        RechazoDelServidor: Si se rechazó la petición.
    """
    if respuesta.status != HTTPStatus.OK and manifiesto:
        diagnostico.registrar("http", "prueba", http=respuesta.status)
    if respuesta.status >= HTTPStatus.INTERNAL_SERVER_ERROR:
        raise ServidorSinRespuesta(ERROR_GENERICO)
    conflicto = reserva and respuesta.status == HTTPStatus.CONFLICT
    if respuesta.status != HTTPStatus.OK and not conflicto:
        raise RechazoDelServidor(ERROR_GENERICO)
    datos = _cuerpo(respuesta, limites, servicio, manifiesto=manifiesto)
    if conflicto:
        if datos == {"error": "reserva_no_autorizada"}:
            raise ConflictoReserva(ERROR_GENERICO)
        raise RechazoDelServidor(ERROR_GENERICO)
    return datos


def _cuerpo(respuesta: HTTPResponse, limites: LimitesRespuesta, servicio: str, *, manifiesto: bool) -> dict[str, Any]:
    limite, plazo = limites.bytes_maximos, limites.plazo
    diagnostico.exigir_lectura(
        TIPO_JSON.fullmatch(respuesta.headers.get("content-type", "")) is not None, "tipo", manifiesto=manifiesto
    )
    diagnostico.exigir_lectura(
        respuesta.headers.get("content-encoding", "identity").lower() == "identity",
        "codificacion",
        manifiesto=manifiesto,
    )
    longitud = respuesta.headers.get("content-length")
    if longitud is not None:
        diagnostico.exigir_lectura(
            len(longitud) <= MAX_DIGITOS_LONGITUD and re.fullmatch(r"0|[1-9][0-9]*", longitud) is not None,
            "longitud",
            manifiesto=manifiesto,
        )
        diagnostico.exigir_lectura(int(longitud) <= limite, "longitud", manifiesto=manifiesto)
    partes = []
    total = 0
    while True:
        espera = min(limites.lectura_s, restante(plazo))
        bloque = transporte.leer_bloque(respuesta, min(TAM_BLOQUE, limite - total + 1), servicio, espera)
        restante(plazo)
        if not bloque:
            break
        total += len(bloque)
        diagnostico.exigir_lectura(total <= limite, "longitud", manifiesto=manifiesto)
        partes.append(bloque)
    diagnostico.exigir_lectura(longitud is None or total == int(longitud), "longitud", manifiesto=manifiesto)
    try:
        return json_cerrado(b"".join(partes))
    except (ValueError, TypeError, RecursionError):
        if manifiesto:
            diagnostico.registrar("forma", "prueba")
        raise
