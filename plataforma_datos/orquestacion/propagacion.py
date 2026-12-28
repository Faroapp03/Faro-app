"""Esperar la versión y los bytes acreditados sin volver a ejecutar un despliegue."""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal, Never

from plataforma_datos.orquestacion import diagnostico_manifiesto as diagnostico
from plataforma_datos.orquestacion import diario_mantenimiento as diario
from plataforma_datos.orquestacion.contrato_activacion import ERROR, ErrorActivacion
from plataforma_datos.orquestacion.errores_mantenimiento import ErrorMantenimiento, ServidorSinRespuesta
from plataforma_datos.orquestacion.respuesta_mantenimiento import ERROR_GENERICO

if TYPE_CHECKING:
    from plataforma_datos.orquestacion.cliente_mantenimiento import ClienteMantenimientoGitHub

PAUSAS_S = (2, 4, 8)
PLAZO_S = 24
# Solo los bytes públicos pueden seguir en caché tras constatar la versión final.
PAUSAS_MANIFIESTO_S = (2, 4, 8, 16, 30)
PLAZO_MANIFIESTO_S = 90


def _detener(fase: str, causa: str) -> Never:
    diario.anotar(fase, "detenida", causa=causa)
    raise ErrorActivacion(ERROR)


def comprobar_propagacion(
    cliente: ClienteMantenimientoGitHub,
    esperada: str,
    anterior: Callable[[], str] | None,
    fase: Literal["version-intermedia", "version-final"],
) -> bool:
    """Repite exclusivamente la lectura si responde la versión previa de esta misma transición.

    Returns:
        Si hubo espera y el llamador debe volver a cotejar los dos despliegues antes de aceptar la lectura.
    """
    servida = cliente.observar_construccion()
    if servida == esperada:
        return False
    previa = anterior() if anterior else None
    if previa is None or servida != previa:
        _detener(fase, "version-ajena")

    def coincide(plazo: float) -> bool:
        observada = cliente.observar_construccion(plazo=plazo)
        if observada not in (esperada, previa):
            _detener(fase, "version-ajena")
        return observada == esperada

    fallo = _esperar_version(coincide, time.monotonic() + PLAZO_S, fase)
    if fallo is not None:
        _detener(fase, fallo)
    return True


def _esperar_version(coincide: Callable[[float], bool], plazo: float, fase: str) -> str | None:
    for intento, pausa in enumerate(PAUSAS_S, start=1):
        if time.monotonic() + pausa >= plazo:
            return "plazo-agotado"
        diario.anotar(fase, "reintento", causa="version-anterior", intento=intento, esperaSegundos=pausa)
        time.sleep(pausa)
        if time.monotonic() >= plazo:
            return "plazo-agotado"
        correcta = coincide(plazo)
        if time.monotonic() >= plazo:
            return "plazo-agotado"
        if correcta:
            diario.anotar(fase, "observada", intento=intento)
            return None
    return "version-anterior-persistente"


def comprobar_lectura(
    coincide: Callable[[float], bool], limite: float, fase: Literal["version-intermedia", "version-final"]
) -> bool:
    """Solo una lectura de la versión anterior acreditada puede devolver False. Cualquier otro fallo se propaga.

    Returns:
        Si se tuvo que esperar antes de obtener la prueba exacta.

    Raises:
        ServidorSinRespuesta: Si se agota el plazo.
        ErrorMantenimiento: Si persiste la versión anterior.
    """
    if time.monotonic() >= limite:
        raise ServidorSinRespuesta(ERROR_GENERICO)
    correcta = coincide(limite)
    ahora = time.monotonic()
    if ahora >= limite:
        raise ServidorSinRespuesta(ERROR_GENERICO)
    if correcta:
        return False
    fallo = _esperar_version(coincide, min(limite, ahora + PLAZO_S), fase)
    if fallo is None:
        return True
    diario.anotar(fase, "detenida", causa=fallo)
    if fallo == "plazo-agotado":
        raise ServidorSinRespuesta(ERROR_GENERICO)
    raise ErrorMantenimiento(ERROR_GENERICO)


@dataclass(frozen=True)
class ManifiestoAnterior:
    """Huella y versión acreditadas por la pareja anterior o el comprobante intermedio."""

    sha256: str
    version: Callable[[], str] | None = None

    def confirmar_version(self, cliente: ClienteMantenimientoGitHub, esperada: str, limite: float) -> None:
        """Tras propagar los bytes, exige la versión final. Consulta el comprobante solo si hay desfase."""
        previa = None

        def coincide(plazo: float) -> bool:
            nonlocal previa
            observada = cliente.observar_construccion(plazo=plazo)
            if observada == esperada:
                return True
            if previa is None and self.version is not None:
                previa = self.version()
                diagnostico.exigir(
                    isinstance(previa, str) and diagnostico.UUID.fullmatch(previa) is not None, "forma", "publico"
                )
            diagnostico.exigir(previa is not None and observada == previa, "version-servida-distinta", "publico")
            return False

        comprobar_lectura(coincide, limite, "version-final")


def esperar_manifiesto(leer: Callable[[float], str | None], esperada: str, anterior: str, limite: float) -> None:
    """Tras identificar el manifiesto anterior solo se acepta la huella pública esperada dentro del plazo."""
    plazo = min(limite, time.monotonic() + PLAZO_MANIFIESTO_S)
    for intento, pausa in enumerate(PAUSAS_MANIFIESTO_S, start=1):
        diagnostico.exigir(time.monotonic() + pausa < plazo, "plazo", "publico")
        diario.anotar("manifiesto-web", "reintento", causa="manifiesto-anterior", intento=intento, esperaSegundos=pausa)
        time.sleep(pausa)
        diagnostico.exigir(time.monotonic() < plazo, "plazo", "publico")
        huella = leer(plazo)
        diagnostico.exigir(time.monotonic() < plazo, "plazo", "publico")
        if huella == esperada:
            diario.anotar("manifiesto-web", "observado", intento=intento)
            return
        diagnostico.exigir(huella == anterior, "huella-distinta", "publico")
    diagnostico.exigir(False, "huella-anterior-persistente", "publico")
