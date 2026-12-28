"""Procedencia, archivos y reglas declaradas de oit; las etapas viven en `ocupaciones/fuentes/oit/lector.py`."""

from types import MappingProxyType

from plataforma_datos.comun.entrada_salida import carpetas
from plataforma_datos.comun.nucleo import ARCHIVO_DE_PROCEDENCIA, ArchivoDescargable

FUENTE = "oit"
ORIGINAL, PREPARADO, VALIDADO = carpetas(FUENTE)
PROCEDENCIA = ORIGINAL / ARCHIVO_DE_PROCEDENCIA
OCUPACIONES = PREPARADO / "ocupaciones-isco08.jsonl"
TAREAS = PREPARADO / "tareas-isco08.jsonl"
CONTRASTE = PREPARADO / "contraste-autor-tabla-a1.json"
DOI_WP140 = "https://doi.org/10.54394/HETP0387"
CITA = (
    "Gmyrek, P., Berg, J., Kamiński, K., Konopczyński, F., Ładna, A., Nafradi, B., Rosłaniec, K., Troszyński, M. "
    "Generative AI and Jobs: A Refined Global Index of Occupational Exposure. ILO Working Paper 140. "
    f"Geneva: International Labour Office, 2025. © ILO. {DOI_WP140}"
)
AVISO_ADAPTACION = (
    "This is an adaptation of a copyrighted work of the International Labour Organization (ILO). This adaptation has "
    "not been prepared, reviewed or endorsed by the ILO and should not be considered an official ILO adaptation. The "
    "ILO disclaims all responsibility for its content and accuracy. Responsibility rests solely with the author(s) of "
    "the adaptation."
)
AVISO_TRADUCCION = (
    "This is a translation of a copyrighted work of the International Labour Organization (ILO). This translation "
    "has not been prepared, reviewed or endorsed by the ILO and should not be considered an official ILO translation. "
    "The ILO disclaims all responsibility for its content and accuracy. Responsibility rests solely with the "
    "author(s) of the translation."
)
PATRON_AVISO = (
    r"This is an? {tipo} of a copyrighted work of the International Labour Organization \(ILO\)\..*?"
    r"Responsibility rests solely with the author\(s\) of the {tipo}\."
)
LICENCIA_CLASIFICACION_OIT = (
    "Clasificación oficial de la OIT anterior a 2023: se usa como clasificación de referencia, citando la fuente."
)
LICENCIA = (
    "WP140: CC BY 4.0 (página 2 del documento), con la cita de la OIT y, en una traducción o una adaptación, su aviso "
    "literal; sin usar el emblema, el nombre ni el logotipo de la OIT como aval. ISCO-08 y notas por tarea: política "
    "de acceso abierto de la OIT, citando a la OIT. Detalle por archivo en «archivos»."
)
PROHIBIDO = "Usar el emblema, el nombre o el logotipo de la OIT como aval de traducciones o adaptaciones."
DOCUMENTO = "wp140-documento.html"
ESTRUCTURA = "isco08-estructura-definiciones.xlsx"
NOTAS_AUTOR = "notas-tareas-isco08-autor.xlsx"
POLITICA = "politica-derechos-oit.html"
ARCHIVOS: list[ArchivoDescargable] = [
    {
        "archivo": DOCUMENTO,
        "nivel": "oficial",
        "titulo": "ILO Working Paper 140, versión HTML oficial (contiene la tabla A1 por ocupación)",
        "url": "https://webapps.ilo.org/static/english/intserv/working-papers/wp140/index.html",
        "licencia": "CC BY 4.0, declarada en la página 2 del documento. Exige cita y aviso de adaptación o traducción.",
    },
    {
        "archivo": ESTRUCTURA,
        "nivel": "oficial",
        "titulo": "ISCO-08: estructura y definiciones oficiales en inglés, con la lista «Tasks include» de cada grupo",
        "url": "https://www.ilo.org/ilostat-files/ISCO/newdocs-08-2021/ISCO-08/ISCO-08%20EN%20Structure%20and%20definitions.xlsx",
        "licencia": LICENCIA_CLASIFICACION_OIT,
    },
    {
        "archivo": NOTAS_AUTOR,
        "nivel": "complementaria",
        "titulo": "Notas por tarea 2025 (Final_Scores_ISCO08_Gmyrek_et_al_2025.xlsx), enlazadas desde la figura 16 del "
        "documento oficial",
        "url": "https://raw.githubusercontent.com/pgmyrek/2025_GenAI_scores_ISCO08/main/Final_Scores_ISCO08_Gmyrek_et_al_2025.xlsx",
        "licencia": "Material complementario del WP140. El documento oficial (CC BY 4.0) remite a él: «task-level "
        "scores within the overall hierarchy of ISCO-08 are available here: "
        "https://pgmyrek.github.io/2025_GenAI_scores_ISCO08/». La política de acceso abierto de la OIT (desde el "
        "3/5/2023) cubre «todos los materiales publicados o puestos a disposición por la OIT… hasta bases de datos», "
        "citando a la OIT. Comprobado el 27/09/2026: el repositorio del autor sigue sin archivo de licencia ni README. "
        "Se recomienda una confirmación escrita de cortesía a la OIT; no es obligatoria.",
    },
    {
        "archivo": POLITICA,
        "nivel": "oficial",
        "titulo": "OIT · Derechos y autorizaciones: política de acceso abierto (evidencia de las condiciones de "
        "reutilización)",
        "url": "https://www.ilo.org/es/derechos-y-autorizaciones",
        "licencia": "Página informativa oficial; se conserva como evidencia de las condiciones de reutilización.",
        "conservar_primera_captura": True,
    },
]
GRADIENTES = MappingProxyType(
    {
        "Exposed: Gradient 4": "gradiente_4",
        "Exposed: Gradient 3": "gradiente_3",
        "Exposed: Gradient 2": "gradiente_2",
        "Exposed: Gradient 1": "gradiente_1",
        "Gradient 4": "gradiente_4",
        "Gradient 3": "gradiente_3",
        "Gradient 2": "gradiente_2",
        "Gradient 1": "gradiente_1",
        "Minimal Exposure": "exposicion_minima",
        "Not Exposed": "no_expuesta",
    }
)
TITULO_TABLA_A1 = "Table A1. ISCO-08 occupations by exposure gradient"
CABECERA_TABLA_A1 = ["Exposure", "4-digit code", "Occupation Name", "Mean", "SD"]
GRUPOS_PRIMARIOS_ISCO08 = 436
OCUPACIONES_TABLA_A1 = 427
MAX_FILAS_AUTOR_SIN_TAREA = 1
TOLERANCIA_A1 = 0.005
HOLGURA = 1e-9
CIFRAS_DEL_GRUPO_PRIMARIO = 4
NIVEL_DEL_GRUPO_PRIMARIO = str(CIFRAS_DEL_GRUPO_PRIMARIO)
MODELOS_DE_LA_NOTA = 2
FRASES_POLITICA = ("sin necesidad de solicitar permiso", "bases de datos")
