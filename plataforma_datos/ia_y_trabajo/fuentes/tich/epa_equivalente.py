"""Compara la respuesta Eurostat conservada con una nueva sin ocultar cambios del dato."""

import json
import re
from datetime import datetime
from typing import Any

from plataforma_datos.ia_y_trabajo.fuentes.tich.constantes import EPA_DATASET

_MAX_DIGITOS_RECUENTO = 19

_FECHAS = frozenset(
    {"DISSEMINATION_TIMESTAMP_DATA", "DISSEMINATION_TIMESTAMP_GLOBAL", "DISSEMINATION_TIMESTAMP_PLANNED", "UPDATE_DATA"}
)


def _pares(pares: list[tuple[str, Any]]) -> dict[str, Any]:
    salida: dict[str, Any] = {}
    for nombre, valor in pares:
        if nombre in salida:
            raise ValueError("Campo JSON duplicado")
        salida[nombre] = valor
    return salida


def _fecha(valor: object) -> None:
    if not isinstance(valor, str) or datetime.fromisoformat(valor).utcoffset() is None:
        raise ValueError("Fecha de publicación inválida")


def _anotaciones(extension: dict[str, Any]) -> int:
    anotaciones = extension["annotation"]
    if not isinstance(anotaciones, list) or not all(isinstance(item, dict) for item in anotaciones):
        raise ValueError("Anotaciones inválidas")
    vistos: set[str] = set()
    recuento: int | None = None
    for item in anotaciones:
        tipo = item.get("type")
        if tipo in _FECHAS:
            if tipo in vistos or set(item) != {"type", "date"}:
                raise ValueError("Anotación de fecha ambigua")
            _fecha(item["date"])
            item["date"] = "[fecha]"
            vistos.add(tipo)
        elif tipo == "OBS_COUNT":
            if tipo in vistos or set(item) != {"type", "title"}:
                raise ValueError("Recuento ambiguo")
            valor = item["title"]
            if not isinstance(valor, str) or re.fullmatch(r"[0-9]+", valor) is None:
                raise ValueError("Recuento inválido")
            if len(valor) > _MAX_DIGITOS_RECUENTO:
                raise ValueError("Recuento fuera de límite")
            recuento = int(valor)
            item["title"] = "[recuento]"
            vistos.add(tipo)
    if vistos != _FECHAS | {"OBS_COUNT"} or recuento is None:
        raise ValueError("Faltan metadatos esperados")
    return recuento


def _normalizar(datos: bytes) -> dict[str, Any]:
    def constante(_valor: str) -> None:
        raise ValueError("Valor JSON no finito")

    documento = json.loads(
        datos,
        object_pairs_hook=_pares,
        parse_constant=constante,
        parse_int=lambda texto: ("entero", texto),
        parse_float=lambda texto: ("decimal", texto),
    )
    if not isinstance(documento, dict) or documento.get("class") != "dataset":
        raise ValueError("Respuesta ajena a una tabla")
    _fecha(documento["updated"])
    documento["updated"] = "[fecha]"
    extension = documento["extension"]
    if not isinstance(extension, dict) or extension.get("id") != EPA_DATASET:
        raise ValueError("Conjunto Eurostat distinto")
    estructura = extension["datastructure"]
    if not isinstance(estructura, dict) or estructura.get("id") != EPA_DATASET:
        raise ValueError("Estructura Eurostat distinta")
    version = estructura.get("version")
    if not isinstance(version, str) or re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", version) is None:
        raise ValueError("Versión de estructura inválida")
    estructura["version"] = "[version]"
    recuento = _anotaciones(extension)
    valores = documento.get("value")
    if not isinstance(valores, (dict, list)):
        raise ValueError("Observaciones inválidas")
    observaciones = valores.values() if isinstance(valores, dict) else valores
    if sum(valor is not None for valor in observaciones) > recuento:
        raise ValueError("Recuento global incoherente")
    return documento


def equivalentes(previo: bytes, nuevo: bytes) -> bool:
    """Comprueba los metadatos globales reconocidos.

    Returns:
        Si el contenido restante es idéntico y puede conservarse el original anterior.
    """
    try:
        return _normalizar(previo) == _normalizar(nuevo)
    except (ValueError, KeyError, TypeError, RecursionError, UnicodeDecodeError, OverflowError):
        return False
