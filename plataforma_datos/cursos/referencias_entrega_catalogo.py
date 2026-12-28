"""Fecha y naturaleza por referencia exacta; no transforma derivados en originales HTTP."""

import sqlite3
from collections.abc import Iterator

from plataforma_datos.cursos.tipos_json import ObjetoJson

NATURALEZAS_FECHA = ("no_acreditada", "declarada_historica", "recepcion_conservada")
NATURALEZAS_DOCUMENTO = ("no_acreditada", "derivado_negocio")
type ClaveReferencia = tuple[str, str, str, str]


def naturalezas(conversion: ObjetoJson) -> dict[ClaveReferencia, ObjetoJson]:
    """Identifica el soporte principal exacto; auxiliares no heredan su naturaleza.

    Returns:
        Mapa por ID/URL/SHA/fecha de referencias explícitamente relacionadas.
    """
    resultado = {}
    for item in conversion["mapa_acceso"]:
        principal, soporte = item["prueba_principal"], item["soporte"]
        fecha = principal["capturado_utc"]
        tipo_fecha = "no_acreditada"
        if soporte.get("recibido_utc") == fecha:
            tipo_fecha = "recepcion_conservada"
        elif soporte.get("recibido_utc") is None and soporte.get("fecha_declarada_utc") == fecha:
            tipo_fecha = "declarada_historica"
        derivado = (
            soporte.get("canal") == "negocio_curso" and soporte.get("respuesta_http_original_conservada") is False
        )
        clave = (item["catalogo_id"], principal["url"], principal["sha256"], fecha)
        naturaleza = {
            "naturaleza_fecha": tipo_fecha,
            "naturaleza_documento": "derivado_negocio" if derivado else "no_acreditada",
        }
        if clave in resultado and resultado[clave] != naturaleza:
            naturaleza = dict.fromkeys(naturaleza, "no_acreditada")
        resultado[clave] = naturaleza
    return resultado


def vinculos_por_entidad(conexion: sqlite3.Connection) -> Iterator[tuple[str, str, sqlite3.Row]]:
    """Recorre ambas clases de vínculos sin excluir los que carezcan de soporte.

    Yields:
        Prefijo de la entidad, columna de su identificador y fila de evidencia para comprobar.
    """
    for prefijo, columna in (("programa:", "programa_id"), ("edicion:", "edicion_id")):
        filas = conexion.execute(
            "SELECT v.programa_id,v.edicion_id,e.id,e.url,e.capturado_utc,e.sha256 FROM vinculos_evidencia v "
            "LEFT JOIN evidencias e ON e.id=v.evidencia_id "
            f"WHERE v.{columna} IS NOT NULL ORDER BY v.evidencia_id,v.{columna},v.id"
        )
        for fila in filas:
            yield prefijo, columna, fila


def referencia_de_entidad(fila: sqlite3.Row, tipos: dict[ClaveReferencia, ObjetoJson]) -> ObjetoJson:
    """Proyecta la naturaleza acreditada para esta referencia exacta.

    Returns:
        Referencia de programa o edición, sin heredar la naturaleza de pruebas distintas.
    """
    clave = (fila["programa_id"], fila["url"], fila["sha256"], fila["capturado_utc"])
    tipo = tipos.get(clave, {"naturaleza_fecha": "no_acreditada", "naturaleza_documento": "no_acreditada"})
    return {
        "url": fila["url"],
        "sha256": fila["sha256"],
        "fecha_referencia": fila["capturado_utc"],
        "alcance": "entidad",
        **tipo,
    }
