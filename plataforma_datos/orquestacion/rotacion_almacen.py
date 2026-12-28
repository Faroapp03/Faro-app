"""Rotación acotada del almacén de una instalación con un único ejecutor autorizado.

El workflow da exclusión desde la reserva hasta la activación. La pausa condicional cierra
el presupuesto a nuevas escrituras durante el recuento. Ante cualquier fallo permanece cerrada.
Solo otra ejecución en exclusiva puede retomar la pausa tras reconstruir el estado desde R2.
"""

import hashlib
import secrets
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from typing import Protocol

from plataforma_datos.orquestacion import presupuesto_almacen as presupuesto
from plataforma_datos.orquestacion import vigilancia_almacen
from plataforma_datos.orquestacion.almacen_trabajos import (
    REFERENCIA,
    AlmacenTrabajos,
    _clave,
    _tupla,
    leer_referencia_exacta,
)
from plataforma_datos.orquestacion.claves_almacen_s3 import CLAVE_CONTROL
from plataforma_datos.orquestacion.contrato_de_trabajos import exigir
from plataforma_datos.orquestacion.publicaciones_almacen import decodificar
from plataforma_datos.orquestacion.punto_de_retorno import DIAS_DE_BUSQUEDA
from plataforma_datos.orquestacion.restauracion_rotacion import Alcance, comprobar

SALDO = presupuesto.CLAVE_PRESUPUESTO
PUBLICACIONES = presupuesto.CLAVE_PUBLICACIONES
TAMANO_LOTE = 20


@dataclass(frozen=True)
class Pieza:
    """Metadatos de un objeto en un único inventario completo."""

    tamano: int
    etag: str
    actualizado: datetime


class Cuenta(AlmacenTrabajos, Protocol):
    """Capacidades adicionales que solo recibe la fase de rotación, fuera de los lectores."""

    prefijo: str
    limite: int

    def listar(self) -> dict[str, Pieza]:
        """Enumera el almacén entero, también los datos fuera de la zona compacta."""
        ...

    def leer(self, clave: str) -> tuple[bytes, str]:
        """Exige un control existente y su revisión fuerte."""
        ...

    def cambiar(self, clave: str, datos: bytes, etag: str) -> bool:
        """Cambia un control con la revisión de la lectura previa."""
        ...

    def acotar(self, pausa: tuple[bytes, str], candidatas: frozenset[str], protegidas: frozenset[str]) -> None:
        """Restringe el permiso del cliente al conjunto exacto tras verificar las restauraciones."""
        ...

    def retirar(self, clave: str) -> None:
        """Retira una pieza de espacio renovable, nunca una carpeta o prefijo."""
        ...


def _cambiar(cuenta: Cuenta, k: str, contenido: bytes, etag: str) -> tuple[bytes, str]:
    exigir(cuenta.cambiar(k, contenido, etag) is True)
    visto = cuenta.leer(k)
    exigir(visto[0] == contenido)
    return visto


def _cerrar(cuenta: Cuenta) -> tuple[bytes, str]:
    contenido, tag = cuenta.leer(SALDO)
    try:
        _, usados, piezas = presupuesto.saldo(contenido, cuenta.limite)
    except presupuesto.SinCapacidad:
        _, usados, piezas = presupuesto.saldo(contenido, cuenta.limite, habilitado=False)
    nuevo = presupuesto.registro(secrets.token_hex(32), cuenta.limite, usados, habilitado=False, renovables=piezas)
    return _cambiar(cuenta, SALDO, nuevo, tag)


def _vence(k: str, objeto: Pieza, hoy: datetime) -> bool:
    if k.startswith("lotes/"):
        dia = date.fromisoformat(k.split("/")[1])
        return (hoy.date() - dia).days >= DIAS_DE_BUSQUEDA and objeto.actualizado <= hoy - timedelta(
            days=DIAS_DE_BUSQUEDA
        )
    return k.startswith(("productos/", "agrupaciones/", "generaciones/", "artefactos/"))


def _plan(
    inventario: dict[str, Pieza], prefijo: str, registro: dict[str, int], alcance: Alcance, hoy: datetime
) -> list[str]:
    decodificar(alcance.control)
    fijas = alcance.protegidas
    exigir(bool(fijas) and fijas <= registro.keys() and all(prefijo + k in inventario for k in fijas))
    exigir(any(k.startswith("productos/blobs/") for k in fijas))
    salida = []
    for k, tamano in registro.items():
        exigir(presupuesto.renovable(k))
        pieza = inventario.get(prefijo + k)
        if pieza is None:
            continue
        exigir(pieza.tamano == tamano)
        if k not in fijas and _vence(k, pieza, hoy):
            salida.append(k)
    return sorted(salida, key=lambda k: (not k.startswith(("generaciones/", "artefactos/")), k))


def _coste(inventario: dict[str, Pieza], cuenta: Cuenta) -> int:
    pesos = {
        cuenta.prefijo + SALDO: presupuesto.MAX_REGISTRO,
        cuenta.prefijo + PUBLICACIONES: presupuesto.MAX_PUBLICACIONES,
    }
    exigir(pesos.keys() <= inventario.keys() and all(inventario[k].tamano <= maximo for k, maximo in pesos.items()))
    n = sum(pesos.get(k, p.tamano) + presupuesto.MARGEN_OBJETO for k, p in inventario.items())
    exigir(n <= cuenta.limite)
    return n


@dataclass(frozen=True)
class _Corte:
    pausa: tuple[bytes, str]
    referencia: tuple[dict, str, bytes]
    visible: str
    huella: Callable[[], str]

    def barrera(self, cuenta: Cuenta, asientos: tuple[bytes, str]) -> None:
        exigir(self.huella() == self.visible and leer_referencia_exacta(cuenta) == self.referencia)
        exigir(cuenta.leer(PUBLICACIONES) == asientos and cuenta.leer(SALDO) == self.pausa)


def _control(inventario: dict[str, Pieza], k: str, lectura: tuple[bytes, str]) -> None:
    exigir(k in inventario and inventario[k].etag == lectura[1] and inventario[k].tamano == len(lectura[0]))


def _retirar(
    cuenta: Cuenta, corte: _Corte, asientos: tuple[bytes, str], esperado: dict[str, Pieza], plan: list[str]
) -> int:
    liberados = 0
    for i, k in enumerate(plan):
        if i % TAMANO_LOTE == 0:
            exigir(cuenta.listar() == esperado)
            corte.barrera(cuenta, asientos)
        exigir(presupuesto.renovable(k))
        cuenta.retirar(k)
        liberados += esperado.pop(cuenta.prefijo + k).tamano
    exigir(cuenta.listar() == esperado)
    corte.barrera(cuenta, asientos)
    exigir(cuenta.listar() == esperado)
    return liberados


def _confirmar(
    cuenta: Cuenta, inicial: dict[str, Pieza], asientos: tuple[bytes, str], alcance: Alcance
) -> tuple[bytes, str]:
    if alcance.control == asientos[0]:
        return asientos
    actual = _cambiar(cuenta, PUBLICACIONES, alcance.control, asientos[1])
    final = cuenta.listar()
    k = cuenta.prefijo + PUBLICACIONES
    _control(final, k, actual)
    inicial[k] = final[k]
    exigir(inicial == final)
    return actual


def _comprobar_recibos(mapa: dict[str, Pieza], prefijo: str, actual: dict) -> None:
    vigente = _tupla(actual["trabajo"])
    ultima = _clave(vigente)
    exigir(prefijo + ultima in mapa)
    for nombre in mapa:
        if nombre.startswith(prefijo + "trabajos/"):
            clave = nombre[len(prefijo) :]
            exigir(CLAVE_CONTROL.fullmatch(clave) is not None)
            revision = int(clave.split("/")[2])
            exigir(revision < vigente["revisionReserva"] or clave == ultima)


@dataclass(frozen=True)
class _Revision:
    corte: _Corte
    asientos: tuple[bytes, str]
    mapa: dict[str, Pieza]
    alcance: Alcance
    plan: list[str]
    registradas: dict[str, int]


def _revisar(cuenta: Cuenta, huella: Callable[[], str], ahora: datetime, *, ensayo: bool) -> _Revision:
    exigir(ahora.tzinfo is not None and cuenta.prefijo.endswith("compacto/v2/"))
    saldo = cuenta.leer(SALDO) if ensayo else _cerrar(cuenta)
    _, usados, piezas = presupuesto.saldo(saldo[0], cuenta.limite, habilitado=ensayo)
    corte = _Corte(saldo, leer_referencia_exacta(cuenta), huella(), huella)
    asientos = cuenta.leer(PUBLICACIONES)
    mapa = cuenta.listar()
    _control(mapa, cuenta.prefijo + SALDO, saldo)
    _control(mapa, cuenta.prefijo + PUBLICACIONES, asientos)
    _control(mapa, cuenta.prefijo + REFERENCIA, (corte.referencia[2], corte.referencia[1]))
    exigir(_coste(mapa, cuenta) <= usados)
    _comprobar_recibos(mapa, cuenta.prefijo, corte.referencia[0])
    alcance = comprobar(cuenta, asientos[0], corte.referencia[0], corte.visible)
    exigir(all(cuenta.prefijo + k in mapa for k in alcance.inventarios))
    vivas = alcance.protegidas | (alcance.inventarios & piezas.keys())
    alcance = replace(alcance, protegidas=frozenset(vivas))
    plan = _plan(mapa, cuenta.prefijo, piezas, alcance, ahora.astimezone(UTC))
    exigir(cuenta.listar() == mapa)
    corte.barrera(cuenta, asientos)
    return _Revision(corte, asientos, mapa, alcance, plan, piezas)


def ensayar(cuenta: Cuenta, huella: Callable[[], str], ahora: datetime) -> None:
    """Verifica el listado y el plan de una instalación activa sin cerrar el presupuesto ni modificar objetos."""
    r = _revisar(cuenta, huella, ahora, ensayo=True)
    vigilancia_almacen.margen(cuenta.limite - _coste(r.mapa, cuenta), len(r.corte.pausa[0]))


def ejecutar(cuenta: Cuenta, huella: Callable[[], str], ahora: datetime) -> dict[str, int]:
    """Restaura antes de retirar y devuelve espacio al escritor solo bajo dos recuentos concordantes.

    Returns:
        Totales agregados sin claves, identificadores ni registros privados.
    """
    r = _revisar(cuenta, huella, ahora, ensayo=False)
    mapa = r.mapa
    actual = _confirmar(cuenta, mapa, r.asientos, r.alcance)
    cuenta.acotar(r.corte.pausa, frozenset(r.plan), r.alcance.protegidas)
    liberados = _retirar(cuenta, r.corte, actual, mapa, r.plan)
    restantes = {k: n for k, n in r.registradas.items() if cuenta.prefijo + k in mapa}
    usados = _coste(mapa, cuenta)
    sello = hashlib.sha256()
    for nombre in sorted(mapa):
        fila = mapa[nombre]
        sello.update(f"{nombre}\0{fila.tamano}\0{fila.etag}\n".encode())
    saldo = presupuesto.registro(sello.hexdigest(), cuenta.limite, usados, renovables=restantes)
    _cambiar(cuenta, SALDO, saldo, r.corte.pausa[1])
    vigilancia_almacen.margen(cuenta.limite - usados, len(saldo))
    return {
        "retirados": len(r.plan),
        "liberados": liberados,
        "reservados": usados,
        "disponibles": cuenta.limite - usados,
    }
