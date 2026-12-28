"""Avisos de capacidad a partir del inventario ya verificado por el supervisor.

La consola solo recibe nombres fijos de cotas y porcentajes. Ningún texto
de un registro, una fuente o un nombre de objeto llega a las anotaciones.
"""

import json
import sys
from pathlib import Path

from plataforma_datos.comun.entrada_salida import sha256
from plataforma_datos.cursos import admision_catalogo as admision
from plataforma_datos.cursos import almacen_catalogo as catalogo
from plataforma_datos.cursos import indices_evidencias
from plataforma_datos.orquestacion import capacidad_generacion as capacidad
from plataforma_datos.orquestacion import generacion_operativa as generacion
from plataforma_datos.orquestacion import presupuesto_almacen as presupuesto
from plataforma_datos.orquestacion.archivos_de_generacion import MAX_ARCHIVOS, _exigir, _propio

POR_CIENTO = 100
AVISAR_DESDE = 75
MARGEN_MINIMO = 350_000_000
Medidas = dict[str, tuple[int, int]]


def medir_catalogo(tamanos: dict[str, int], control: dict) -> Medidas:
    """Cuenta los cuerpos físicos y cada uso de un índice según la admisión del catálogo.

    Returns:
        Numerador y límite de cada recurso. El índice sirve como procedencia y como índice de pruebas.
    """
    pruebas = control["archivos_conservados"]
    referencias = control["procedencia"].values()
    nombres = {r["archivo"] for r in pruebas}
    trozos = sum(n for k, n in tamanos.items() if k.endswith(".trozo") and k not in nombres)
    indice = tamanos[catalogo.CONTROL]
    total = 2 * indice + trozos + sum(tamanos[r["archivo"]] for r in referencias) + sum(tamanos[k] for k in nombres)
    return {
        "base del catálogo": (tamanos["catalogo.sqlite3"], admision.MAX_SQLITE),
        "pruebas del catálogo": (total, admision.MAX_TOTAL_ENTRADAS),
        "índice del catálogo": (indice, indices_evidencias.MAX_INDICE),
        "referencias del catálogo": (len(pruebas), indices_evidencias.MAX_ARCHIVOS),
    }


def _medir(origen: Path, documento: dict) -> Medidas:
    registros = documento["archivos"]
    trozos = sum(1 for r in registros if capacidad.TROZO.fullmatch(r["ruta"]))
    medidas = {
        "archivos de la generación": (len(registros) - trozos, MAX_ARCHIVOS),
        "trozos compartidos": (trozos, MAX_ARCHIVOS),
        "tamaño de la generación": (documento["bytesTotales"], generacion.MAX_TOTAL_BYTES),
        "manifiesto de la generación": ((origen / "manifiesto.json").stat().st_size, generacion.MAX_MANIFIESTO_BYTES),
    }
    prefijo = catalogo.RUTA.as_posix() + "/"
    filas = {r["ruta"].removeprefix(prefijo): r for r in registros if r["ruta"].startswith(prefijo)}
    if catalogo.CONTROL in filas:
        ruta = origen / "contenido" / catalogo.RUTA / catalogo.CONTROL
        _propio(ruta)
        _exigir(
            ruta.stat().st_size <= indices_evidencias.MAX_INDICE and sha256(ruta) == filas[catalogo.CONTROL]["sha256"]
        )
        with ruta.open("rb") as archivo:
            datos = archivo.read(indices_evidencias.MAX_INDICE + 1)
        _exigir(len(datos) == filas[catalogo.CONTROL]["bytes"])
        medidas.update(medir_catalogo({k: r["bytes"] for k, r in filas.items()}, json.loads(datos)))
    return medidas


def avisar(medidas: Medidas) -> None:
    """Anota en el registro del trabajo las cotas próximas a agotarse."""
    for recurso, (usado, limite) in medidas.items():
        porcentaje = usado * POR_CIENTO // limite
        if porcentaje >= AVISAR_DESDE:
            print(
                f"::warning title=Capacidad de Faro::Uso de {recurso} al {porcentaje} %. "
                "Revisar antes de la siguiente entrega.",
                file=sys.stderr,
            )


def margen(disponible: int, registro: int) -> None:
    """Distingue la falta de espacio en bytes del tamaño del propio control."""
    if disponible < MARGEN_MINIMO:
        print(
            "::warning title=Capacidad de Faro::Quedan menos de 350 MB de margen para la siguiente copia. "
            "Revisar la rotación.",
            file=sys.stderr,
        )
    avisar({"registro de rotación": (registro, presupuesto.MAX_REGISTRO)})


def vigilar(origen: Path, revision: str, huella: str) -> None:
    """Mide una generación que ya superó la validación. No altera ni admite datos."""
    documento = generacion.leer_manifiesto_generacion(origen, revision, huella)
    avisar(_medir(origen, documento))
