"""Lo que heredan del entorno de quien actualiza las órdenes del área (`actualizar.ejecutar_orden`).

Solo las variables de ENTORNO_HEREDADO, más la política de red de npm y, en Linux, la biblioteca de Python. Las claves
y los perfiles no llegan a las descargas ni a las pruebas. Lo usan también el ejecutor de producción
(`ejecutor_operativo`) y el ensayo con datos grabados (`entorno_del_ensayo`), a través de `actualizar`.
La única excepción es la clave diaria de la firma (FIRMA_DE_LA_WEB): no se hereda, y solo la recibe quien construye la
web, que la pide con `firma_de_la_web`.
La carpeta de los tramos de la composición (TRAMOS_DE_LA_COMPOSICION) tampoco se hereda: solo la recibe la orden que
compone el catálogo de Cursos, que la pide con `tramos_de_la_composicion`.
Python estándar.
"""

from collections.abc import Mapping

from plataforma_datos.comun.red import agente_de_usuario
from plataforma_datos.orquestacion.procesos import bibliotecas_de_python

ENTORNO_HEREDADO = (
    "PATH",
    "HOME",
    "USER",
    "LOGNAME",
    "SHELL",
    "TERM",
    "LANG",
    "LC_ALL",
    "LC_CTYPE",
    "TZ",
    "TMPDIR",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "http_proxy",
    "https_proxy",
    "no_proxy",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "NODE_EXTRA_CA_CERTS",
    "PLAYWRIGHT_BROWSERS_PATH",
    "FARO_HUMO_CHROMIUM",
    "FARO_HOY",
    "FARO_INSTANTE",
    "FARO_TURNOS_ENTRE_PROCESOS",
    "FARO_COMPOSICION_SIN_MEMORIA",
)

FIRMA_DE_LA_WEB = ("FARO_FIRMA_DIARIA", "FARO_FIRMA_DIARIA_DIAS")
TRAMOS_DE_LA_COMPOSICION = ("FARO_TRAMOS_DE_COMPOSICION",)


def entorno_de_las_ordenes(entorno: Mapping[str, str]) -> dict[str, str]:
    """Filtra el entorno que heredan las órdenes del área.

    Args:
        entorno: El entorno del proceso que actualiza.

    Returns:
        Variables admitidas, política de npm y biblioteca del runtime; nunca una ruta ambiental.
    """
    filtrado = {nombre: valor for nombre, valor in entorno.items() if nombre in ENTORNO_HEREDADO}
    return {
        **filtrado,
        **bibliotecas_de_python(),
        "npm_config_user_agent": agente_de_usuario(),
        "npm_config_update_notifier": "false",
    }


def firma_de_la_web(entorno: Mapping[str, str]) -> dict[str, str]:
    """Aparta del entorno la clave diaria de la firma, para quien construye la web y para nadie más.

    Args:
        entorno: El entorno del proceso que actualiza.

    Returns:
        Las variables de FIRMA_DE_LA_WEB que están y no son vacías; ninguna otra.
    """
    return {nombre: entorno[nombre] for nombre in FIRMA_DE_LA_WEB if entorno.get(nombre)}


def tramos_de_la_composicion(entorno: Mapping[str, str]) -> dict[str, str]:
    """Aparta del entorno la carpeta de los tramos, para la orden que compone el catálogo y para ninguna otra.

    Args:
        entorno: El entorno del proceso que actualiza.

    Returns:
        Las variables de TRAMOS_DE_LA_COMPOSICION que están y no son vacías; ninguna otra.
    """
    return {nombre: entorno[nombre] for nombre in TRAMOS_DE_LA_COMPOSICION if entorno.get(nombre)}
