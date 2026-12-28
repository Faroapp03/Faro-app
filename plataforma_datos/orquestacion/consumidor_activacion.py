"""Consumidor de la autoridad de activación: conserva el estado confirmado y aplica cada transición con CAS.

Solo sustituye el estado por una respuesta confirmada del servidor y comprueba que la activación devuelta es la que
manda esta ejecución: la de su trabajo o, en un reintento, la que reintenta.
"""

import time
from typing import Any

from urllib3.exceptions import HTTPError

from plataforma_datos.orquestacion import diario_mantenimiento as diario
from plataforma_datos.orquestacion.abandono_activacion import observado
from plataforma_datos.orquestacion.adaptador_versiones import AdaptadorVersiones, ConfiguracionActivacion
from plataforma_datos.orquestacion.cliente_mantenimiento import (
    PLAZO_FASE_S,
    ClienteMantenimientoGitHub,
    _solo_errores_cerrados,
)
from plataforma_datos.orquestacion.contrato_activacion import exigir
from plataforma_datos.orquestacion.lectura_activacion import CURSOS, PRINCIPAL, dos_servicios, leer_estado
from plataforma_datos.orquestacion.lectura_manifiesto_publico import corte_transitorio
from plataforma_datos.orquestacion.propagacion import ManifiestoAnterior


class Consumidor:
    """Conserva el estado confirmado y exige permiso aplicado antes de cada mutación externa."""

    def __init__(self, configuracion: ConfiguracionActivacion, cliente: ClienteMantenimientoGitHub) -> None:
        self.configuracion = configuracion
        self.cliente = cliente
        operacion = "leer-recuperacion" if configuracion.ejecucion.recuperacion_activacion else "leer"
        self.estado = leer_estado(cliente.activacion(operacion))
        self.trabajo_conservado: tuple[dict[str, Any], bytes] | None = None
        self._confirmada: dict[str, Any] | None = None
        self._version_anterior: str | None = None

    def reservar(self) -> None:
        """Recuerda la publicación sustituida únicamente si se adquirió una reserva nueva con esa revisión."""
        previa = self.estado["ultimaActivacion"]
        revision = self.estado["revision"]
        self._confirmada = None
        self._version_anterior = None
        if self.transicion("reservar") == "aplicado":
            exigir(self.actual["fase"] == "reservada" and self.actual["revisionBase"] == revision)
            if previa is not None and previa["fase"] == "confirmada" and dos_servicios(previa):
                self._confirmada = previa

    def acreditar_anterior(self, adaptador: AdaptadorVersiones) -> None:
        """Antes de subir Cursos, liga la última huella confirmada a la pareja que sirve el proveedor.

        Si solo cambió el principal, la prueba OIDC debe identificar su versión actual y los mismos bytes.
        Cualquier cambio durante la prueba interrumpe la preparación antes del primer efecto.
        """
        previa, actual = self._confirmada, self.actual
        if previa is None or not dos_servicios(actual):
            return
        exigir(actual["fase"] == "preparada")
        anteriores = actual["evidencia"]["anterior"]
        cursos = {"versionId": previa[CURSOS.version], "deploymentId": previa[CURSOS.deployment]}
        if anteriores[CURSOS.nombre] != cursos:
            return
        principal = anteriores[PRINCIPAL.nombre]
        version = principal["versionId"]
        if principal != {"versionId": previa["versionId"], "deploymentId": previa["deploymentId"]}:
            huella = previa["evidencia"]["sha256ManifiestoWeb"]
            with _solo_errores_cerrados():
                self._acreditar_revision(version, huella)
            exigir(observado(adaptador, actual) == anteriores)
        self._version_anterior = version

    def _acreditar_revision(self, version: str, huella: str) -> None:
        """Repite una vez los GET en caso de corte, con otro JWT y sin renovar el plazo.

        Raises:
            HTTPError: Falló el transporte. El llamante convierte el error en un diagnóstico cerrado.
        """
        plazo = time.monotonic() + PLAZO_FASE_S
        try:
            self.cliente._prueba_manifiesto(version, huella, plazo)
        except HTTPError as error:
            if not corte_transitorio(error) or time.monotonic() >= plazo:
                raise
            diario.anotar("manifiesto-web", "reintento", categoria="transporte", canal="prueba")
            self.cliente._prueba_manifiesto(version, huella, plazo)

    def manifiesto_anterior(self) -> ManifiestoAnterior | None:
        """Entrega únicamente el antecedente acreditado antes de publicar ambos servicios.

        Returns:
            La huella que admite una espera acotada o None si falta el cotejo exacto.
        """
        previa, version = self._confirmada, self._version_anterior
        if previa is None or version is None or version == self.actual["versionId"]:
            return None
        return ManifiestoAnterior(previa["evidencia"]["sha256ManifiestoWeb"], lambda: version)

    @property
    def actual(self) -> dict[str, Any]:
        """La activación vigente, que tiene que ser la que manda esta ejecución.

        Returns:
            La última activación confirmada por el servidor.
        """
        actual = self.estado["ultimaActivacion"]
        exigir(actual is not None)
        trabajo, ejecucion = actual["trabajo"], self.configuracion.ejecucion
        autoridad = actual.get("reintento", trabajo)
        exigir(all(autoridad[k] == v for k, v in self.referencia().items()))
        exigir(trabajo["runAttempt"] == "1" and ("reintento" in actual or trabajo["accion"] == ejecucion.accion))
        exigir(autoridad["confianza"]["sha"] == ejecucion.revision_codigo)
        return actual

    def referencia(self) -> dict[str, Any]:
        """Devuelve la selección fija del candidato original, también durante su recuperación.

        Returns:
            Tupla privada de la construcción ya confirmada.
        """
        ejecucion = self.configuracion.ejecucion
        return {
            "solicitudId": ejecucion.solicitud_id,
            "revisionReserva": ejecucion.revision_reserva,
            "runId": ejecucion.run_id,
        }

    def _operacion(self, operacion: str, revision: int, previa: dict | None) -> tuple[str, int]:
        if not self.configuracion.ejecucion.recuperacion_activacion or operacion == "reintentar":
            return operacion, revision
        exigir(operacion in ("recuperar", "paso"))
        relevo = previa.get("recuperacion") if previa is not None else None
        vigente = relevo is not None and relevo["intento"] == self.configuracion.ejecucion.run_attempt
        if operacion == "recuperar" and vigente:
            revision = relevo["revisionBase"]
        if operacion == "paso":
            exigir(vigente)
            operacion = "paso-recuperacion"
        return operacion, revision

    def transicion(
        self, operacion: str, paso: dict[str, Any] | None = None, reintento: dict[str, Any] | None = None
    ) -> str:
        """Aplica CAS y sustituye el estado únicamente por una respuesta confirmada.

        Returns:
            aplicado o repetido; conflictos cierran la ejecución.
        """
        previa = self.estado["ultimaActivacion"]
        autoridad = previa.get("reintento", previa["trabajo"]) if previa is not None else None
        misma = autoridad is not None and all(autoridad[k] == v for k, v in self.referencia().items())
        revision = previa["revisionBase"] if operacion == "reservar" and misma else self.estado["revision"]
        operacion, revision = self._operacion(operacion, revision, previa)
        recuperacion = self.configuracion.ejecucion.recuperacion_activacion
        solicitud = {**self.referencia(), "revisionEsperada": revision}
        if paso is not None:
            solicitud["paso"] = paso
        if reintento is not None:
            solicitud["reintentoDe"] = reintento
        respuesta = self.cliente.activacion(operacion, solicitud)
        exigir(respuesta["estado"] in ("aplicado", "repetido"))
        self.estado = leer_estado(respuesta)
        actual = self.actual
        if recuperacion and operacion != "reintentar":
            exigir(actual.get("recuperacion", {}).get("intento") == self.configuracion.ejecucion.run_attempt)
        if misma:
            exigir(actual["trabajo"] == previa["trabajo"])
            if previa["evidencia"] is not None:
                exigir(actual["evidencia"] == previa["evidencia"])
        if paso is not None:
            fase = {"preparar": "preparada", "rechazar": "rechazada", "abandonar": "abandonada"}.get(
                paso["tipo"], paso["tipo"]
            )
            if paso["tipo"] == "anotar-rechazo":
                fase = previa["fase"]
                exigir(actual.get("detenida") == {"motivo": paso["motivo"], "observado": paso["observado"]})
            else:
                exigir("detenida" not in actual)
            exigir(actual["fase"] == fase)
            for campo in ("evidencia", PRINCIPAL.version, PRINCIPAL.deployment, CURSOS.version, CURSOS.deployment):
                if campo in paso:
                    exigir(actual[campo] == paso[campo])
        diario.anotar("activacion", respuesta["estado"], operacion=operacion, faseServicio=actual["fase"])
        return respuesta["estado"]
