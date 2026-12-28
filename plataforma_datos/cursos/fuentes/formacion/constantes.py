"""Metadatos, límites y tablas de la fuente de formación, definidos junto a su motivo y usados por su cadena."""

from collections.abc import Mapping
from pathlib import Path
from typing import Final

from plataforma_datos.comun.entrada_salida import carpetas

FUENTE: Final[str] = "formacion"
ORIGINAL, PREPARADO, VALIDADO = carpetas(FUENTE)
PREPARADOS: Final[Mapping[str, Path]] = {
    "eures": PREPARADO / "esco-cosispe.jsonl",
    "especialidades": PREPARADO / "sepe-especialidades.jsonl",
    "soc": PREPARADO / "soc-especialidades.jsonl",
    "cursos": PREPARADO / "soc-cursos.jsonl",
    "digcomp": PREPARADO / "digcomp-3.0.json",
    "registro_aprendizaje": PREPARADO / "registro-aprendizaje.json",
}
SEPE: Final[str] = "sepe"
PATRON_CURSOS: Final[str] = r"soc-cursos-([0-9]{4}-[0-9]{2}-[0-9]{2})\.json"
RELACIONES: Final[Mapping[str, str]] = {
    "exactMatch": "exacta",
    "closeMatch": "cercana",
    "broadMatch": "amplia",
    "narrowMatch": "estrecha",
}
FICHA_CURSO: Final[str] = (
    "https://serveiocupacio.gencat.cat/ca/persones/vull-formar-me/cercadors-formacio-especialitats/cercador-integrat/"
    "fitxa-curs.html?codi_curso_seleccionado="
)
FICHA_SEPE: Final[str] = "https://sede.sepe.gob.es/es/portaltrabaja/resources/pdf/especialidades/"
INICIO_TABLA_EURES: Final[str] = "Classification 1 URI"
COLUMNAS_EURES: Final = (
    INICIO_TABLA_EURES,
    "Classification 2 ID",
    "Classification 2 PrefLabel",
    "Mapping relation",
)
COLUMNAS_SEPE: Final = (
    "CÓDIGO",
    "DENOMINACIÓN",
    "VERSIÓN",
    "FAMILIA PROFESIONAL",
    "ÁREA PROFESIONAL",
    "NIVEL DE CUALIFICACIÓN",
    "MODALIDAD DE IMPARTICIÓN",
    "DURACIÓN TOTAL",
)
HOJA_SEPE: Final[int] = 2
ESPECIALIDADES_SEPE: Final[int] = 7565
ESPECIALIDADES_SEPE_CON_OCUPACIONES: Final[int] = 4677
ESPECIALIDADES_SOC: Final[int] = 2882
MIN_OCUPACIONES_EURES: Final[int] = 2900
MIN_CURSOS_IDENTIFICADOS: Final[float] = 0.9
MIN_COMPETENCIAS_DIGCOMP: Final[int] = 21
MIN_RESULTADOS_DIGCOMP: Final[int] = 500
TIPOS_RESULTADO_DIGCOMP: Final = {"Knowledge", "Skill", "Attitude"}
DESTINATARIOS_POR_TIPO: Final[Mapping[str, str]] = {"Formació ocupacional": "en-busqueda-de-empleo"}
MAX_DIAS_COPIA_CURSOS: Final[int] = 30
