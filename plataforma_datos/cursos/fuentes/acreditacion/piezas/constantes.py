"""Constantes de la acreditación: carpetas, direcciones, pasajes literales, umbrales y listas revisadas a mano."""

from typing import NamedTuple

from plataforma_datos.comun.entrada_salida import carpetas
from plataforma_datos.comun.estadisticas import SITIO_INE as INE
from plataforma_datos.comun.nucleo import ARCHIVO_DE_PROCEDENCIA, DATOS, RAIZ

FUENTE = "acreditacion"
ORIGINAL, PREPARADO, VALIDADO = carpetas(FUENTE)
PROCEDENCIA = ORIGINAL / ARCHIVO_DE_PROCEDENCIA
CERTIFICADOS = PREPARADO / "certificados.jsonl"
CORRESPONDENCIA = PREPARADO / "correspondencia-cno94-cno11.json"
NORMAS = PREPARADO / "normas.json"
REGISTRO_A_MANO = PREPARADO / "paginas-registradas.json"
RESUMEN = PREPARADO / "resumen.json"
NOMBRE_FUENTE = "Acreditación de competencias · certificados profesionales y ocupaciones relacionadas"

BOE = "https://www.boe.es"
INDICE = "BOE-A-2013-3092"
ARCHIVO_DEL_INDICE = "boe-indice-rd-189-2013.html"
FECHAS_POSTERIORES = {
    "2013-08-02": tuple(range(610, 629)),
    "2013-12-13": tuple(range(982, 994)),
    "2014-06-27": (548,),
    "2022-09-13": (748,),
    "2023-07-04": (569,),
}
CORRESPONDENCIA_CNO94 = f"{INE}/daco/daco42/clasificaciones/cno11_correspcno94.xls"
ARCHIVO_CNO94 = "ine-cno11-cno94.xls"


class Norma(NamedTuple):
    """Una norma que se lee para comprobar literales los pasajes en que se apoya el bloque."""

    archivo: str
    boe: str
    titulo: str


EQUIVALENCIAS = Norma("boe-norma-rd-2022-151.html", "BOE-A-2022-4205", "Real Decreto 151/2022: texto consolidado")
REGLAMENTO = Norma("boe-norma-rd-2023-659.html", "BOE-A-2023-16889", "Real Decreto 659/2023: texto consolidado")
LEY = Norma("boe-norma-lo-2022-3.html", "BOE-A-2022-5139", "Ley Orgánica 3/2022: texto consolidado")
PASAJES = {
    "edad": (REGLAMENTO, "Tener dieciocho años cumplidos en el momento de realizar la inscripción, cuando se trate de "
             "estándares de competencia de nivel 1 y veinte años para los niveles 2 y 3"),
    "experiencia": (REGLAMENTO, "justificar, al menos tres años, con un mínimo de 2.000 horas trabajadas en total, "
                    "en los últimos quince años"),
    "experiencia_nivel_1": (REGLAMENTO, "se requerirán dos años de experiencia laboral con un mínimo de 1.000 horas "
                            "trabajadas en total"),
    "formacion": (REGLAMENTO, "justificar, al menos 300 horas, en los últimos diez años"),
    "formacion_nivel_1": (REGLAMENTO, "Para los estándares de competencia de nivel 1, se requerirán al menos "
                          "200 horas"),
    "provisional": (REGLAMENTO, "Las personas mayores de veinticinco años que reúnan los requisitos de experiencia "
                    "laboral o formativa"),
    "sanidad": (REGLAMENTO, "a excepción de las vinculadas a la Familia Profesional Sanidad, salvo autorización "
                "expresa o normativa que así lo permita del organismo regulador de la profesión"),
    "permanente": (REGLAMENTO, "procedimiento administrativo abierto de forma permanente"),
    "plazo_legal": (LEY, "un plazo de resolución de seis meses"),
    "equivalencia": (EQUIVALENCIAS, "La declaración de equivalencia de dichas unidades de competencia tiene los "
                     "efectos de acreditación parcial acumulable"),
}  # fmt: skip

LICENCIA_BOE = (
    "Condiciones de reutilización del BOE (licencia tipo de 27/06/2024, https://www.boe.es/informacion/aviso_legal/): "
    "reutilización libre citando «Basado en datos de la Agencia Estatal Boletín Oficial del Estado» con enlace a "
    "https://www.boe.es, sin desnaturalizar el sentido, diciendo que un texto consolidado es de carácter meramente "
    "informativo y con la fecha de su última actualización. Las disposiciones normativas no son objeto de propiedad "
    "intelectual (art. 13 del texto refundido de la Ley de Propiedad Intelectual)."
)
CITA_BOE = (
    "Basado en datos de la Agencia Estatal Boletín Oficial del Estado (https://www.boe.es): reales decretos de los "
    "certificados de profesionalidad, Real Decreto 151/2022, Real Decreto 659/2023 y Ley Orgánica 3/2022 (textos "
    "consolidados, de carácter meramente informativo, y PDF originales)."
)
CITA_INE = "Fuente: INE, correspondencia entre la CNO-94 y la CNO-11 (www.ine.es)."
CITA_SOC = (
    "Generalitat de Catalunya. Servei Públic d'Ocupació de Catalunya: especialitats formatives i unitats formatives "
    "(datos abiertos, ODC-BY 1.0)."
)

PAGINAS_REGISTRADAS = {
    "tramite": {
        "titulo": "Tràmits gencat · Acreditació de competències professionals (FPCAT), trámite 21900",
        "url": {
            "ca": "https://tramits.gencat.cat/ca/tramits/tramits-temes/21900_Acreditat",
            "es": "https://tramits.gencat.cat/es/tramits/tramits-temes/21900_Acreditat",
        },
        "comprobado": "2026-10-06",
        "sha256": {
            "ca": "c4e0eb4becea7e2567320737589ffc9ecb61aec89569e790ee1e593c15a010a7",
            "es": "975c272c661908d3e6e205676f732039fe80338aa5bc52063766deb3ab1025b2",
        },
        "dice": "«Data d'actualització 18.05.2026». Opciones: Sol·licitar la inscripció; Inscripció per a convenis "
        "amb entitats; Presentació d'esmenes, escrits i documents.",
    },
    "expedicion": {
        "titulo": "Tràmits gencat · Sol·licitud de certificats professionals i acreditacions parcials acumulables",
        "url": {
            "ca": "https://tramits.gencat.cat/ca/tramits/tramits-temes/"
            "Sollicitud-de-certificats-professionals-i-acreditacions-parcials-acumulables",
        },
        "comprobado": "2026-10-06",
        "sha256": {"ca": "0ef1f185dc54b16b7d85f1ef779dad174c2867acbfd1a4fbd3ce907d68dd7728"},
        "dice": "«Data d'actualització 28.10.2025». «Taxes: No s'han de pagar taxes per a aquest tràmit.»",
    },
    "agencia": {
        "titulo": "Agència FP.CAT · Em vull acreditar",
        "url": {"ca": "https://fp.gencat.cat/ca/acreditacio/em-vull-acreditar/"},
        "comprobado": "2026-10-06",
        "sha256": None,
        "dice": "Dirección enlazada por el Consorci d'Educació de Barcelona (edubcn.cat, página leída el 06/10/2026). "
        "Sin copia conservada: fp.gencat.cat no admite lectura automática en su robots.txt y la página se renueva "
        "guardándola a mano.",
    },
    "orientacion": {
        "titulo": "Agència FP.CAT · Cercador de Punts d'Informació i Orientació professionals",
        "url": {
            "ca": "https://fp.gencat.cat/ca/detalls/article/Cercador-de-Punts-dInformacio-i-Orientacio-professionals"
        },
        "comprobado": "2026-10-06",
        "sha256": None,
        "dice": "Dirección publicada en los metadatos oficiales del conjunto qsgb-mu78 de Dades Obertes de Catalunya "
        "(«Enllaços relacionats», leído el 06/10/2026). Sin copia conservada: fp.gencat.cat no admite lectura "
        "automática en su robots.txt y la página se renueva guardándola a mano.",
    },
    "cornella": {
        "titulo": "Ajuntament de Cornellà · Acreditació de competències professionals",
        "url": {
            "ca": "https://www.cornella.cat/ca/treballar-a-cornella/busco-feina/acreditacio-de-competencies-professionals"
        },
        "comprobado": "2026-10-07",
        "sha256": {"ca": "9234794dff5589c399578145415284edeb91fd1107e833acf26cfac5228f4b63"},
        "dice": "«El Servei Local d'Ocupació de Cornellà és punt d'informació i orientació del procés d'acreditació de "
        "competències professionals»; «les persones interessades podran passar per Can Mercader amb Cita Prèvia»; "
        "«Tel. 93 474 33 99».",
        "telefono": "93 474 33 99",
    },
    "sindicatura": {
        "titulo": "Sindicatura de Comptes de Catalunya · Informe 15/2026, servicio de acreditación de competencias "
        "profesionales de la Agència FP.CAT (agosto de 2026)",
        "url": {"ca": "https://www.sindicatura.cat/informes"},
        "comprobado": "2026-10-06",
        "sha256": {"ca": "815ee97bd2b1888fce11f2f4576a1c1687d6e64c2ab5668781be488d984921d2"},
        "dice": "Plazo medio de resolución: 8,9 meses con la aplicación anterior y 10,9 meses con la nueva "
        "(pp. 45–47); la normativa fija 6 meses.",
    },
}
SIN_ENLACE = ("sindicatura", "cornella")
PUNTO_DE_INFORMACION = "cornella"
PENDIENTES = [
    "TodoFP (Ministerio de Educación, FP y Deportes): fichas de los certificados con sus puestos de trabajo y los "
    "módulos de FP que convalidan; pendiente de permiso, no se usa.",
    "INCUAL: catálogo de estándares de competencias (nombres vigentes de cada estándar); pendiente de permiso, no se "
    "usa: los nombres de las unidades son los del BOE y los del SOC.",
    "Resolució PRE/735/2024, anexo 1.2: texto de la resolución sin leer; se usa la lista de la Agència FP.CAT de "
    "cualificaciones no disponibles (febrero de 2025, fuente agencia).",
    "Agència FP.CAT: qué versión de las unidades de SSCS0108 acredita hoy (UC0249_2… o sus equivalentes del Real "
    "Decreto 151/2022); consulta escrita pendiente.",
]
MAX_DIAS_REGISTRO = 60
HORAS_NIVEL_1 = 1000

MIN_PARTE_CON_ANEXO = 0.97
MIN_PARTE_UNIDADES_EN_EL_ANEXO = 0.95
MIN_PARTE_CODIGOS_CONOCIDOS = 0.97
MIN_REALES_DECRETOS_DEL_INDICE = 90
EJEMPLOS = (
    ("4311.1", "ADGD0308", "ocupacion"),
    ("5322.1", "SSCS0108", "grupo"),
    ("9313.1", "EOCB0208", "ocupacion"),
    ("4226.1", "ADGG0408", "ocupacion"),
    ("4226.1", "ADGG0208", "grupo"),
    ("5223.6", "COMV0108", "grupo"),
    ("4224.1", "HOTA0308", "grupo"),
)
EJEMPLOS_DE_GRUPO = (("5223", "COMV0108"), ("5322", "SSCS0108"), ("9313", "EOCB0208"))
DESCARTADAS = (
    ("5223.6", "IMPP0208"),
    ("5223.6", "AGAJ0110"),
    ("5223.6", "ARTB0112"),
    ("5245.1", "COMV0108"),
    ("2166.15", "AGAO0308M"),
    ("5223", "AGAJ0110"),
    ("5223", "ARTB0112"),
    ("5223", "TMVG0210"),
    ("5223", "IMPP0208"),
    ("5120.1.3", "HOTR0508"),
    ("4323.3", "COML0111"),
    ("3115.1.22", "FMEE0208"),
    ("7127.1", "FMEE0208"),
    ("7125.1", "SSCM0108"),
    ("3141.2.4", "AGAJ0110"),
    ("7523.1", "MAMD0109"),
    ("3118.3.7", "FMEC0309"),
    ("8211.2", "FMEM0111"),
    ("2320.1.16", "AGAJ0208"),
    ("3111.3", "TCPF0312"),
    ("3112.1.3", "TCPF0312"),
    ("3112.1.4", "TCPF0312"),
    ("3119.13", "TCPF0312"),
)
ADMITIDAS = DATOS / "revisiones" / FUENTE / "admitidas.tsv"
REGLA_DE_LA_REVISION = RAIZ / "docs" / "acreditacion" / "norma-fijada.md"
DESCARTADAS_EN_LA_REVISION = DATOS / "revisiones" / FUENTE / "descartadas.tsv"
HUELLA_DE_LA_REGLA: str | None = "a141f1b2c9ff92acc6b19845549c79a92a2ead02ea2d403040a64bbd779d56c8"
LARGO_HUELLA_EN_LA_LISTA = 12
JUICIOS_DE_LA_REVISION = ("v2_A", "v2_B", "v3_A", "v3_B")
MINIMO_DE_JUICIOS_C = 3
CABECERA_DE_LA_REVISION = (
    "esco",
    "certificado",
    "estratos",
    "en_la_cadena",
    "decision",
    *JUICIOS_DE_LA_REVISION,
    "cita",
    "fecha",
    "regla_sha256",
    "id",
)
ESTRATOS_POR_OCUPACION = frozenset({"A1", "VIGENTE-ocupacion"})
PALABRAS_VACIAS = {"de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "al", "por", "para", "con"}
MIN_PARECIDO_MISMO_CODIGO = 0.25
ERRATAS_DE_NIVEL = {
    "QUIO0212": "El anexo del Real Decreto 989/2013 dice «nivel 2», pero su cualificación de referencia es QUI477_3 y "
    "el SOC lo da de nivel 3.",
}
HORAS_SIN_CUADRAR = frozenset(
    {
        "AFDA0112",
        "AFDA0212",
        "AFDA0611",
        "ARTB0111",
        "ARTB0211",
        "ELEE0109",
        "ELEE0209",
        "ELEQ0108",
        "ELEQ0208",
        "ELES0111",
        "ENAA0109",
        "EOCE0109",
        "FMEA0111",
        "FMEA0211",
        "HOTR0209",
        "IEXM0209",
        "IEXM0309",
        "IEXM0409",
        "IMAQ0210",
        "MAPN0109",
        "QUIM0309",
        "SEAD0111",
        "SEAD0112",
        "SEAD0512",
        "SSCE0112",
        "SSCE0212",
        "TCPF0209",
        "TCPF0309",
        "TCPP0712",
        "TMVG0210",
        "TMVU0110",
        "TMVU0111",
        "TMVU0210",
        "TMVU0212",
        "TMVU0311",
        "TMVU0312",
        "TMVU0412",
        "TMVU0512",
    }
)
LARGO_CODIGO_OFICIAL = 8


class Pagina(NamedTuple):
    """Una página que se descarga: su archivo en originales/, su dirección y su título en la procedencia."""

    archivo: str
    url: str
    titulo: str
    licencia: str = LICENCIA_BOE


class Texto(NamedTuple):
    """El texto de un real decreto: su número, su fecha, de qué archivo sale y sus líneas."""

    numero: str
    fecha: str
    archivo: str
    lineas: list[str]
