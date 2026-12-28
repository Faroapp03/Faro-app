"""Constantes de la fuente Citilab que comparten su lector, su paginación y su cobertura."""

FUENTE = "citilab"
API = "https://www.citilab.eu/wp-json/wp/v2"
POR_PAGINA = 100
MAX_PAGINAS = 20
PAGINA_DE_COMPROBACION = "la fuente responde con una página de comprobación y no con datos"
LICENCIA = (
    "Condiciones de uso de citilab.eu (https://www.citilab.eu/condicions-dus/, fechadas el 23/09/2026 y "
    "consultadas el 06/10/2026), apartado 7: «Sólo se autoriza la utilización de los contenidos del dominio web con "
    "fines informativos y de servicio, siempre que se cite o se haga referencia a la fuente». Faro muestra solo "
    "hechos, con la fuente y el enlace a la ficha; sin descripciones, imágenes ni logos."
)
VOCABULARIOS = ("public", "tipus-formacio")
CONSULTAS = (
    ("formacio", "id,modified,link,title,content,public,estat,tipus-formacio", "Fichas de formación"),
    (VOCABULARIOS[0], "id,slug,name", "Vocabulario «a quién se dirige»"),
    (VOCABULARIOS[1], "id,slug,name", "Vocabulario «tipo de formación»"),
)
