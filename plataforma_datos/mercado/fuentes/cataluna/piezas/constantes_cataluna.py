"""Procedencia, archivos y reglas declaradas de cataluna; las etapas viven en `mercado/fuentes/cataluna/lector.py`."""

import re

from plataforma_datos.comun.entrada_salida import carpetas
from plataforma_datos.comun.periodos import MESES_CA, MESES_ES
from plataforma_datos.mercado.fuentes.censo.piezas.constantes_censo import CATALUNA

FUENTE = "cataluna"
ORIGINAL, PREPARADO, _ = carpetas(FUENTE)
CENSO = {nivel: PREPARADO / f"ocupados-cno{nivel}.jsonl" for nivel in ("3", "2")}
CONTRATACION = PREPARADO / "contratacion-cno4.jsonl"
CONTEXTO = PREPARADO / "contexto.json"
TABLA_TOTALES = "C_P1_IND_PRINCIPALS_TOT_CAT"
TABLA_CONTRATACION = "C_P2_MES_IND"
TABLA_MUJERES = "C_P3_PC1_SEXE"
SEXO_MUJER_OBSERVATORI = "Dona"
OBSERVATORI = "observatori-{}-{}.json"
PATRON_OBSERVATORI = re.compile(OBSERVATORI.replace(".", r"\.").format(TABLA_CONTRATACION, r"(\d{4}-\d{2})"))
VISOR = "https://treballperocupacions.observatoritreball.gencat.cat/treballperocupacions/assets/datas"
MESES = dict(zip(MESES_CA, MESES_ES, strict=True))
CITA_CENSO = (
    "Elaboración propia con datos extraídos del sitio web del INE: www.ine.es (Censo de Población 2021, ocupados de 16 "
    "y más años; consulta del 27/09/2026). CC BY 4.0."
)
CITA_OBSERVATORI = (
    "Font: Observatori del Treball i Model Productiu, Generalitat de Catalunya. Treball per ocupacions: dades a "
    "{periodo} (actualització del {actualizacion})."
)
CITA_OBSERVATORI_SIN_FECHA = (
    "Font: Observatori del Treball i Model Productiu, Generalitat de Catalunya. Treball per ocupacions: "
    "dades a {periodo}."
)
PATRON_ACTUALIZACION = re.compile(r"actualització del (\d{2}/\d{2}/\d{4})")
TERRITORIO = CATALUNA
CAMPOS_PORCENTAJE_CENSO = ("pct_mujeres", "pct_menores_30", "pct_55_o_mas")
CAMPOS_CENSO = ("ocupados", *CAMPOS_PORCENTAJE_CENSO)
CAMPOS_CONTRATACION = (
    "personas_contratadas",
    "personas_contratadas_anterior",
    "variacion_pct",
    "pct_indefinidos",
    "pct_mujeres_contratos",
)
EDAD_JOVEN = 30
EDAD_MAYOR = 55
MIN_VARIACION = 100
TOLERANCIA_TOTALES_CENSO = 0.001
GRUPO_GRANDE = 10_000
MAX_DIFERENCIA_OCUPADOS = 0.15
MAX_DIFERENCIA_PUNTOS_MUJERES = 3
MIN_OCUPACIONES_OBSERVATORI = 470
MAX_EXCESO_SUMA_OCUPACIONES = 1.35
MARGEN_TAULA13 = 0.10
