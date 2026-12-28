"""Las pruebas que una batería da por fallidas, leídas de su salida entera, para que el informe las nombre siempre.

La cola de una salida larga trae el recuento («5 fallidas»), pero no cuáles: el ejecutor de Node escribe cada fallo en
su sitio, entre miles de resultados, y unittest los agrupa antes de su resumen. Este módulo recorre la salida completa
antes de que el informe la recorte y devuelve una línea por prueba fallida, con su archivo, su nombre y su error.
El nombre y el error se separan con « — », que el saneado del informe no confunde con una clave y su valor.
"""

import json
import re

PREFIJO = "Prueba fallida:"
SEPARADOR = " — "
MAX_LINEA = 500
MAX_ERROR_SIN_SANEAR = 4 * MAX_LINEA
MARCA_NODE = '"type":"test:fail"'
SIN_CAUSA_PROPIA = frozenset({"subtestsFailed", "cancelledByParent"})
CABECERA_PYTHON = re.compile(r"^(?:FAIL|ERROR): (?P<prueba>\S+) \((?P<lugar>[^)\s]+)\)")
SEPARADOR_PYTHON = re.compile(r"^(?:={20,}|-{20,})$")
TRAZA_PYTHON = "Traceback (most recent call last):"


def _resumir(texto: object) -> str:
    """El error en una sola línea, con los saltos de una comparación como « | », acotado antes de sanearlo.

    Returns:
        El error resumido, de MAX_ERROR_SIN_SANEAR caracteres como mucho.
    """
    lineas = [fila.strip() for fila in str(texto)[: MAX_ERROR_SIN_SANEAR * 2].splitlines() if fila.strip()]
    return " | ".join(lineas)[:MAX_ERROR_SIN_SANEAR]


def recortar(linea: str) -> str:
    """Acota una línea ya saneada a MAX_LINEA caracteres, con «…» si se recorta.

    Returns:
        La línea, entera o recortada.
    """
    return linea if len(linea) <= MAX_LINEA else linea[: MAX_LINEA - 1] + "…"


def _de_node(linea: str) -> str | None:
    """La línea de una prueba de Node fallida.

    Returns:
        «archivo › prueba — error», o None si la línea no es un fallo o es uno sin causa propia (SIN_CAUSA_PROPIA).
    """
    try:
        evento = json.loads(linea)
    except ValueError:
        return None
    if not isinstance(evento, dict) or evento.get("type") != "test:fail" or not isinstance(evento.get("data"), dict):
        return None
    datos = evento["data"]
    detalles = datos.get("details") if isinstance(datos.get("details"), dict) else {}
    error = detalles.get("error") if isinstance(detalles.get("error"), dict) else {}
    tipo = error.get("tipoDeFallo")
    if tipo in SIN_CAUSA_PROPIA or (tipo is None and detalles.get("type") == "suite"):
        return None
    causa = error.get("causa")
    mensaje = causa.get("mensaje") if isinstance(causa, dict) and causa.get("mensaje") else error.get("mensaje", "")
    archivo = str(datos.get("file") or "").replace("\\", "/").rsplit("/", 1)[-1]
    return f"{PREFIJO} {archivo} › {datos.get('name', '')}{SEPARADOR}{_resumir(mensaje)}"


def _bloque_python(lineas: list[str], inicio: int) -> list[str]:
    """Las líneas con texto de la traza de un FAIL o ERROR, entre el separador que la abre y el que la cierra.

    Returns:
        Las líneas de la traza; vacía si la salida termina antes.
    """
    bloque: list[str] = []
    abierta = False
    for indice in range(inicio + 1, len(lineas)):
        fila = lineas[indice]
        if SEPARADOR_PYTHON.match(fila.strip()):
            if abierta:
                break
            abierta = True
        elif abierta and fila.strip():
            bloque.append(fila)
    return bloque


def _de_python(lineas: list[str], inicio: int) -> str:
    """La línea de un FAIL o ERROR de unittest que empieza en `inicio`.

    Returns:
        «módulo.Clase.prueba — excepción», con la excepción final de su traza (la última, si van encadenadas).
    """
    cabecera = CABECERA_PYTHON.match(lineas[inicio])
    bloque = _bloque_python(lineas, inicio)
    trazas = [i for i, fila in enumerate(bloque) if fila.startswith(TRAZA_PYTHON)]
    despues = bloque[trazas[-1] + 1 :] if trazas else bloque[-1:]
    error = "\n".join(fila for fila in despues if not fila.startswith((" ", "\t")))
    lugar = cabecera["lugar"] if cabecera else ""
    return f"{PREFIJO} {lugar}{SEPARADOR}{_resumir(error)}"


def nombradas(salida: str) -> list[str]:
    """Una línea por prueba fallida que nombra la salida, en su orden y sin repetir, todavía sin sanear ni recortar.

    Returns:
        Las líneas de las pruebas fallidas de Node y de unittest; vacía si la salida no nombra ninguna.
    """
    encontradas: dict[str, None] = {}
    lineas = salida.splitlines()
    for indice, linea in enumerate(lineas):
        if MARCA_NODE in linea:
            fallo = _de_node(linea.strip())
        elif CABECERA_PYTHON.match(linea):
            fallo = _de_python(lineas, indice)
        else:
            continue
        if fallo is not None:
            encontradas.setdefault(fallo)
    return list(encontradas)
