"""Promoción del selector final después de comprobar la reserva por la vía OIDC."""

from collections.abc import Callable
from typing import Any

from plataforma_datos.orquestacion.activacion_ranuras import MAX_PASOS, preparar_intermedia
from plataforma_datos.orquestacion.adaptador_ranuras import AdaptadorRanuras
from plataforma_datos.orquestacion.cliente_ranuras import ClienteRanuras
from plataforma_datos.orquestacion.consumidor_activacion import Consumidor
from plataforma_datos.orquestacion.contrato_activacion import (
    ERROR,
    ID_VERSION,
    ErrorActivacion,
    EstadoDespliegueAtrasado,
    exigir,
    texto,
)
from plataforma_datos.orquestacion.errores_mantenimiento import ActivacionNoDisponible, ServidorSinRespuesta
from plataforma_datos.orquestacion.respuesta_mantenimiento import ERROR_GENERICO


def _probar_intermedia(
    consumidor: Consumidor, cliente: ClienteRanuras, adaptador: AdaptadorRanuras, ancla: dict[str, Any]
) -> dict[str, Any]:
    actual = consumidor.actual
    cursos = {"versionId": actual["versionIdCursos"], "deploymentId": actual["deploymentIdCursos"]}
    prueba = preparar_intermedia(cliente, adaptador, consumidor.referencia(), ancla, cursos)
    estado = cliente.leer(consumidor.referencia())
    exigir(estado is not None and estado["ancla"] == ancla)
    progreso = estado["progreso"]
    exigir(
        progreso["fase"] == "principal-intermedio-confirmado" and progreso["versionIntermedia"] == prueba["versionId"]
    )
    return progreso


def promover_final(
    consumidor: Consumidor,
    cliente: ClienteRanuras,
    adaptador: AdaptadorRanuras,
    reserva: tuple[dict[str, Any], dict[str, Any]],
    confirmar: Callable[..., None],
) -> None:
    """Promueve una vez. Un acuse válido con estado anterior admite solo verificar su identidad.

    Raises:
        ServidorSinRespuesta: La autoridad falló mientras se verificaba el acuse privado.
    """
    ancla, progreso = reserva
    version = consumidor.actual["versionId"]
    try:
        adaptador.promover_intermedio(version, progreso["deploymentIntermedio"])
    except EstadoDespliegueAtrasado as error:
        try:
            observado = Consumidor(consumidor.configuracion, consumidor.cliente)
            exigir(observado.estado == consumidor.estado and observado.actual == consumidor.actual)
            estado = cliente.leer(observado.referencia())
            exigir(estado is not None and estado["ancla"] == ancla and estado["progreso"] == progreso)
            exigir(error.version_id == version and error.anterior_id == progreso["deploymentIntermedio"])
            confirmar(observado, adaptador.base, acuse={"versionId": version, "deploymentId": error.deployment_id})
            consumidor.estado = observado.estado
        except ActivacionNoDisponible:
            raise ServidorSinRespuesta(ERROR_GENERICO) from None


def publicar_selector_final(
    consumidor: Consumidor,
    cliente: ClienteRanuras,
    adaptador: AdaptadorRanuras,
    ancla: dict[str, Any],
    callbacks: tuple[Callable[..., None], Callable[[dict[str, Any]], None]],
) -> None:
    """Sube y promueve el selector candidato solo tras acreditar la reserva y el UUID intermedio.

    La intención nativa precede a cada efecto. Un acuse perdido solo se reconcilia leyendo inventario o
    estado servido; si falta evidencia no se repite el efecto. El camino de un servicio no usa esta función.

    Raises:
        ErrorActivacion: Si el estado no converge dentro del límite o la intención no está en la fase esperada.
    """
    confirmar, conservar = callbacks
    for _ in range(MAX_PASOS):
        fase = consumidor.actual["fase"]
        if fase == "cursos-confirmado":
            progreso = _probar_intermedia(consumidor, cliente, adaptador, ancla)
            conservar(progreso)
            if consumidor.transicion("paso", {"tipo": "subiendo"}) == "aplicado":
                version = adaptador.subir_final()
                texto(version, ID_VERSION)
                consumidor.transicion("paso", {"tipo": "subida", "versionId": version})
            continue
        if fase == "subiendo":
            versiones = adaptador.buscar_final()
            exigir(len(versiones) == 1)
            texto(versiones[0], ID_VERSION)
            consumidor.transicion("paso", {"tipo": "subida", "versionId": versiones[0]})
            continue
        if fase == "subida":
            progreso = _probar_intermedia(consumidor, cliente, adaptador, ancla)
            conservar(progreso)
            if consumidor.transicion("paso", {"tipo": "promoviendo"}) == "aplicado":
                promover_final(consumidor, cliente, adaptador, (ancla, progreso), confirmar)
            continue
        if fase == "promoviendo":
            confirmar(consumidor, adaptador.base)
            continue
        if fase == "confirmada":
            return
        raise ErrorActivacion(ERROR)
    raise ErrorActivacion(ERROR)
