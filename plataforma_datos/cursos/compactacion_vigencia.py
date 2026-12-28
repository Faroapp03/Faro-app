"""Reorganiza solo una copia provisional de Cursos antes de la siguiente evaluación.

Cada consulta mantiene su huella y su instante. La huella variable del cuerpo pasa
a los parámetros del evento. Así, dos capturas de la misma estructura pueden
compartir los nodos inmutables aunque haya cambiado el documento consultado.
"""

import json
import re
import shutil
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path

from plataforma_datos.comun.entrada_salida import sha256
from plataforma_datos.cursos import admision_catalogo as admision
from plataforma_datos.cursos import almacen_vigencia as vigencia
from plataforma_datos.cursos import auditoria_snapshot_catalogo as auditoria
from plataforma_datos.cursos import contenidos_vigencia as nodos
from plataforma_datos.cursos.auditoria_snapshot_catalogo import exigir
from plataforma_datos.cursos.tipos_json import ValorJson

MIN_BYTES = 512 * 1024 * 1024
MIN_CAPTURAS = 80_000
BYTES_POR_CAPTURA = 8_000
AHORRO_MINIMO = 5
POR_CIENTO = 100
MAX_CACHE = 9_000
MAX_NODOS = 8_000_000
TABLAS = ("observaciones_vigencia", "evaluaciones_vigencia")


def _huellas(dato: ValorJson, variables: set[str]) -> None:
    if isinstance(dato, dict):
        valor = dato.get("sha256")
        if (
            "localizador" in dato
            and "capturado_utc" in dato
            and isinstance(valor, str)
            and re.fullmatch("[0-9a-f]{64}", valor)
        ):
            variables.add(valor)
        for campo in dato.values():
            _huellas(campo, variables)
    elif isinstance(dato, list):
        for elemento in dato:
            _huellas(elemento, variables)


def _verificar(ruta: Path, huella: str) -> int:
    admision.exigir_ruta_sin_enlaces(ruta)
    exigir(ruta.is_file() and ruta.stat().st_nlink == 1, "La copia de trabajo debe ser un archivo propio")
    cantidad = ruta.stat().st_size
    exigir(cantidad <= admision.MAX_SQLITE, "Copia de trabajo demasiado grande")
    auditoria.comprobar_cierre(ruta)
    exigir(sha256(ruta) == huella, "La copia ha cambiado durante la reorganización")
    return cantidad


def _oportunidad(origen: sqlite3.Connection, cantidad: int) -> int:
    nodos.verificar_esquema(origen)
    exigir(not origen.execute("SELECT 1 FROM sqlite_schema WHERE type='trigger'").fetchone(), "Trigger no previsto")
    total, menor, mayor = origen.execute("SELECT count(*),min(id),max(id) FROM contenidos_vigencia").fetchone()
    if not total or menor != 1 or total != mayor or total > MAX_NODOS:
        return 0
    juntas = origen.execute(
        "SELECT count(*) FROM contenidos_vigencia WHERE instr(contenido,?) "
        "AND instr(contenido,?) AND instr(contenido,?)",
        ('["k","capturado_utc"]', '["k","localizador"]', '[["k","sha256"],["r",'),
    ).fetchone()[0]
    return total if juntas >= max(MIN_CAPTURAS, cantidad // BYTES_POR_CAPTURA) else 0


def _guardar(destino: sqlite3.Connection, original: dict, dato: ValorJson, cache: dict) -> str:
    variables = {v for v in original["variables"] if isinstance(v, str)}
    _huellas(dato, variables)
    nuevo = nodos.codificar(destino, dato, identidades=variables, variables=frozenset({("revision_observaciones",)}))
    contenido = vigencia.json_canonico(nuevo)
    exigir(len(contenido.encode()) <= nodos.MAX_BYTES_LOGICOS, "Registro físico excesivo")
    reconstruido = nodos.decodificar(destino, json.loads(contenido), cache=cache)
    exigir(
        vigencia.json_canonico(reconstruido) == vigencia.json_canonico(dato), "El registro ha cambiado al reconstruirlo"
    )
    return contenido


def _anotar(cache: dict, usados: bytearray) -> None:
    for _, identificador in cache:
        usados[identificador] = 1
    cache.clear()


def _reescribir(origen: sqlite3.Connection, destino: sqlite3.Connection, tabla: str, usados: bytearray) -> None:
    lecturas, comprobaciones = {}, {}
    for fila in origen.execute("SELECT rowid AS posicion,* FROM " + tabla + " ORDER BY rowid"):
        valores = dict(fila)
        posicion = valores.pop("posicion")
        exigir(vigencia.sello_fisico(valores) == valores["huella_fisica"], "Registro de origen sin sello válido")
        inicial = json.loads(valores["contenido"])
        dato = nodos.decodificar(origen, inicial, cache=lecturas)
        valores["contenido"] = _guardar(destino, inicial, dato, comprobaciones)
        cambio = destino.execute(
            "UPDATE " + tabla + " SET contenido=?,huella_fisica=? WHERE rowid=?",
            (valores["contenido"], vigencia.sello_fisico(valores), posicion),
        )
        exigir(cambio.rowcount == 1, "No se ha podido identificar una fila única")
        if len(lecturas) > MAX_CACHE:
            _anotar(lecturas, usados)
        if len(comprobaciones) > MAX_CACHE:
            comprobaciones.clear()
    _anotar(lecturas, usados)


def _probar(origen: sqlite3.Connection, ruta: Path, total: int) -> bool:
    usados = bytearray(total + 1)
    with closing(sqlite3.connect(ruta)) as destino:
        destino.execute("PRAGMA cache_size=-65536")
        destino.execute("PRAGMA foreign_keys=ON")
        tamano = destino.execute("PRAGMA page_size").fetchone()[0]
        destino.execute(f"PRAGMA max_page_count={admision.MAX_SQLITE // tamano}")
        destino.execute("DELETE FROM contenidos_vigencia")
        for tabla in TABLAS:
            _reescribir(origen, destino, tabla, usados)
        if usados.count(1) != total:
            return False
        destino.commit()
        destino.execute("VACUUM")
        exigir(destino.execute("PRAGMA foreign_key_check").fetchone() is None, "Referencia incompleta tras reorganizar")
    return True


def _propuesta(ruta: Path, huella: str, replica: Path, cantidad: int) -> bool:
    with closing(sqlite3.connect(ruta.resolve().as_uri() + "?mode=ro&immutable=1", uri=True)) as origen:
        origen.row_factory = sqlite3.Row
        origen.execute("PRAGMA cache_size=-65536")
        total = _oportunidad(origen, cantidad)
        if not total:
            return False
        shutil.copyfile(ruta, replica)
        _verificar(replica, huella)
        if not _probar(origen, replica, total):
            return False
    return replica.stat().st_size * POR_CIENTO <= cantidad * (POR_CIENTO - AHORRO_MINIMO)


def reorganizar_copia(ruta: Path, huella: str) -> bool:
    """Prueba compartir estructuras antes de que el productor selle la salida.

    El productor ya admitió la entrada y trabaja en un directorio privado nuevo.
    Cualquier discrepancia impide la promoción. Nunca modifica un catálogo instalado.

    Returns:
        Si se sustituyó la copia por otra íntegra con todos sus datos y ahorro suficiente.
    """
    cantidad = _verificar(ruta, huella)
    if cantidad < MIN_BYTES or shutil.disk_usage(ruta.parent).free < 3 * admision.MAX_SQLITE:
        return False
    with tempfile.TemporaryDirectory(dir=ruta.parent, prefix=".vigencia-") as temporal:
        replica = Path(temporal) / "copia.sqlite3"
        if not _propuesta(ruta, huella, replica, cantidad):
            return False
        salida = sha256(replica)
        auditoria.auditar(replica)
        _verificar(replica, salida)
        _verificar(ruta, huella)
        replica.replace(ruta)
    return True
