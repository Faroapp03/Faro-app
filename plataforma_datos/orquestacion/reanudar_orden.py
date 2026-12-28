"""Continúa una intención ya aplicada únicamente si todavía puede ganar la primera emisión."""

from collections.abc import Callable
from typing import Any

from plataforma_datos.orquestacion.activacion import _desplegar
from plataforma_datos.orquestacion.activacion_cursos_ranuras import _CursosDoble
from plataforma_datos.orquestacion.activacion_ranuras import _sonda
from plataforma_datos.orquestacion.activacion_selector_ranuras import promover_final
from plataforma_datos.orquestacion.adaptador_ranuras import AdaptadorRanuras
from plataforma_datos.orquestacion.cliente_ranuras import ClienteRanuras
from plataforma_datos.orquestacion.comprobante_ranuras import version_intermedia_conservada
from plataforma_datos.orquestacion.consumidor_activacion import Consumidor
from plataforma_datos.orquestacion.contrato_activacion import ID_VERSION, exigir, texto
from plataforma_datos.orquestacion.lectura_activacion import CURSOS, INCIERTAS


def emitir_pendiente(
    consumidor: Consumidor, cliente: ClienteRanuras, doble: AdaptadorRanuras, confirmar: Callable[..., None]
) -> None:
    """Revalida una intención persistida antes del corte, sin repetir una orden incierta.

    Solo se entra con la marca de protocolo nueva. Una lectura de ausencia no autoriza a emitir. La escritura
    condicional del adaptador es obligatoria aun cuando el almacén no haya mostrado el permiso ya consumido.
    """
    actual = consumidor.actual
    fase = actual["fase"]
    if fase not in (*INCIERTAS, CURSOS.confirmado):
        return
    exigir("cierre" not in actual and "detenida" not in actual and "reintento" not in actual)
    ejecucion = consumidor.configuracion.ejecucion
    if ejecucion.recuperacion_activacion:
        exigir(actual.get("recuperacion", {}).get("intento") == ejecucion.run_attempt)
    else:
        exigir("recuperacion" not in actual and ejecucion.run_attempt == "1")
    referencia = consumidor.referencia()
    estado = cliente.leer(referencia)
    exigir(estado is not None and estado["ancla"] == doble.ancla)
    progreso = estado["progreso"]
    if fase == CURSOS.confirmado:
        fase = progreso["fase"]
        if fase not in ("subiendo-intermedio", "promoviendo-intermedio"):
            return
    exigir(doble.ordenes is not None)
    if doble.ordenes.consumida(fase):
        return
    vigente = Consumidor(consumidor.configuracion, consumidor.cliente)
    exigir(vigente.estado == consumidor.estado and vigente.actual == actual)
    if fase in (CURSOS.subiendo, CURSOS.promoviendo):
        _cursos(consumidor, doble, progreso)
        return
    _principal(consumidor, cliente, doble, estado, confirmar)


def _cursos(consumidor: Consumidor, doble: AdaptadorRanuras, progreso: dict[str, Any]) -> None:
    actual = consumidor.actual
    fase = actual["fase"]
    exigir(progreso["fase"] == "reservada")
    doble.comprobar_anterior(doble.ancla, doble.ancla["cursos"])
    if fase == CURSOS.subiendo:
        exigir(not doble.buscar_cursos())
        version = doble.subir_cursos()
        texto(version, ID_VERSION)
        consumidor.transicion("paso", {"tipo": CURSOS.subida, CURSOS.version: version})
    else:
        exigir(doble.buscar_cursos() == [actual[CURSOS.version]])
        exigir(_desplegar(consumidor, _CursosDoble(doble, consumidor), CURSOS, actual))


def _principal(
    consumidor: Consumidor,
    cliente: ClienteRanuras,
    doble: AdaptadorRanuras,
    estado: dict[str, Any],
    confirmar: Callable[..., None],
) -> None:
    actual, progreso = consumidor.actual, estado["progreso"]
    fase = progreso["fase"] if actual["fase"] == CURSOS.confirmado else actual["fase"]
    referencia = consumidor.referencia()
    cursos = {"versionId": actual[CURSOS.version], "deploymentId": actual[CURSOS.deployment]}
    if fase in ("subiendo-intermedio", "promoviendo-intermedio"):
        doble.comprobar_anterior(doble.ancla, cursos)
        if fase == "subiendo-intermedio":
            exigir(not doble.buscar_intermedio())
            version = doble.subir_intermedio()
            texto(version, ID_VERSION)
            cliente.paso(referencia, progreso["revision"], {"tipo": "intermedio-subido", "versionId": version})
        else:
            version = progreso["versionIntermedia"]
            exigir(doble.buscar_intermedio() == [version])
            doble.promover_intermedio(version, doble.ancla["principal"]["deploymentId"])
        return
    exigir(progreso["fase"] == "principal-intermedio-confirmado")
    _comprobar_retorno(consumidor, cliente, doble, estado, cursos)
    if fase == "subiendo":
        exigir(not doble.buscar_final())
        version = doble.subir_final()
        texto(version, ID_VERSION)
        consumidor.transicion("paso", {"tipo": "subida", "versionId": version})
    else:
        exigir(fase == "promoviendo" and doble.buscar_final() == [actual["versionId"]])
        promover_final(consumidor, cliente, doble, (doble.ancla, progreso), confirmar)


def _comprobar_retorno(
    consumidor: Consumidor,
    cliente: ClienteRanuras,
    doble: AdaptadorRanuras,
    estado: dict[str, Any],
    cursos: dict[str, str],
) -> None:
    referencia, progreso = consumidor.referencia(), estado["progreso"]
    exigir(doble.ordenes is not None)
    deployment = progreso["deploymentIntermedio"]
    version = version_intermedia_conservada(consumidor, doble.ordenes.almacen, doble.ancla, deployment=deployment)
    exigir(version == progreso["versionIntermedia"])
    if consumidor.actual["fase"] == "subiendo":
        _sonda(cliente, referencia, estado, doble, cursos)
    else:
        exigir(doble.observar_intermedio(version, cursos) == deployment)
    exigir(cliente.leer(referencia) == estado)
