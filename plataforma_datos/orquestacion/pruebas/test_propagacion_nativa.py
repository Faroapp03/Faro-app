"""Activación nativa con autoridad y proveedor simulados. Solo se espera una publicación acreditada."""

import copy
import unittest
from unittest.mock import Mock, call, patch

from urllib3.exceptions import ReadTimeoutError

from plataforma_datos.orquestacion import propagacion
from plataforma_datos.orquestacion.cliente_mantenimiento import RUTA_PRUEBA_MANIFIESTO, ClienteMantenimientoGitHub
from plataforma_datos.orquestacion.contrato_activacion import ErrorActivacion
from plataforma_datos.orquestacion.errores_mantenimiento import ErrorMantenimiento
from plataforma_datos.orquestacion.pruebas import test_activacion_dos_servicios as dos

ANTIGUA = "a" * 64
AJENA = "f" * 64
REVISION = "00000000-0000-0000-0000-000000000022"
DESPLIEGUE = "00000000-0000-0000-0000-000000000023"
PRUEBA = {"version": 1, "versionId": REVISION, "sha256ManifiestoWeb": ANTIGUA}


class PropagacionNativaTest(unittest.TestCase):
    """El artefacto se firma y coteja con la cadena de pruebas. Los cambios de tráfico son simulados."""

    def setUp(self) -> None:
        """Prepara los UUID del despliegue confirmado anterior y la autoridad del ciclo siguiente."""
        f = self.f = dos.DosServiciosTest()
        self.addCleanup(f.doCleanups)
        f.setUp()
        self.previa = {
            "revisionBase": 0,
            "trabajo": {**f.cliente.trabajo, "solicitudId": "00000000-0000-4000-8000-000000000075", "runId": "111"},
            "fase": "confirmada",
            "creadoEn": 1,
            "actualizadoEn": 2,
            "evidencia": {
                "sha256Indice": "c" * 64,
                "sha256ManifiestoWeb": ANTIGUA,
                "generacion": {"revisionCodigo": dos.base.CODIGO, "sha256Manifiesto": "d" * 64},
                "artefacto": {**f.artefacto, "sha256Artefacto": "b" * 64},
                "anterior": copy.deepcopy(f.servido),
            },
            **f.servido["principal"],
            "versionIdCursos": dos.ANTERIOR_CURSOS,
            "deploymentIdCursos": dos.DEPLOYMENT_ANTERIOR_CURSOS,
            "error": None,
        }
        f.cliente.estado.update(revision=10, ultimaActivacion=self.previa)
        f.cliente.huella_publicada = Mock(side_effect=AssertionError("Lectura pública antes de promover"))
        f.cliente._origen = f.config.origen_publico
        f.cliente._token = Mock(return_value="oidc-sintetico")
        f.cliente._pedir = Mock(side_effect=AssertionError("Lectura OIDC no prevista"))
        f.cliente._prueba_manifiesto = ClienteMantenimientoGitHub._prueba_manifiesto.__get__(f.cliente)
        # Aísla las pausas de propagación de las que hace Python al esperar a otros procesos.
        self.pausa = Mock(return_value=None)
        reloj = Mock(monotonic=propagacion.time.monotonic, sleep=self.pausa)
        self.enterContext(patch.object(propagacion, "time", reloj))
        self.leer = Mock(side_effect=[ANTIGUA, f.web_sha])
        cliente = Mock(_cerrado=False, _huella_manifiesto_publico=self.leer)
        cliente.observar_construccion = f.cliente.observar_construccion
        f.cliente.comprobar_manifiesto_web = ClienteMantenimientoGitHub.comprobar_manifiesto_web.__get__(cliente)

    def test_solo_lecturas_hasta_el_ultimo_intento(self) -> None:
        """La espera máxima del manifiesto conserva una subida y una promoción por servicio."""
        self.leer.side_effect = [ANTIGUA] * len(propagacion.PAUSAS_MANIFIESTO_S) + [self.f.web_sha]
        self.assertEqual(self.f.ejecutar()["fase"], "confirmada")
        self.assertEqual(self.pausa.call_args_list, [call(p) for p in propagacion.PAUSAS_MANIFIESTO_S])
        self.assertEqual(self.f.cliente.pasos, dos.RECORRIDO)
        self.assertEqual(self.f.efectos, dos.EFECTOS)
        self.assertEqual(self.f.cliente.observar_construccion.call_count, 2)

    def test_huella_ajena_inmediata(self) -> None:
        """Una huella desconocida bloquea aun si la respuesta siguiente iba a coincidir."""
        self.leer.side_effect = [AJENA, self.f.web_sha]
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.pausa.assert_not_called()
        self.assertEqual(self.f.fase(), "promoviendo")

    def test_huella_ajena_durante_espera(self) -> None:
        """El permiso de espera se extingue en la primera lectura ajena."""
        self.leer.side_effect = [ANTIGUA, AJENA, self.f.web_sha]
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.pausa.assert_called_once_with(propagacion.PAUSAS_MANIFIESTO_S[0])
        self.assertEqual(self.f.fase(), "promoviendo")

    def test_persistencia_y_recuperacion(self) -> None:
        """Si persiste la anterior, solo se puede cerrar al ver la nueva sin más efectos."""
        self.leer.side_effect = [ANTIGUA] * (len(propagacion.PAUSAS_MANIFIESTO_S) + 1) + [ANTIGUA, self.f.web_sha]
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.assertEqual(self.f.fase(), "promoviendo")
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar(reconciliar=True)
        self.assertEqual(self.pausa.call_count, len(propagacion.PAUSAS_MANIFIESTO_S))
        self.assertEqual(self.f.recuperar()["fase"], "confirmada")
        self.assertEqual(self.f.efectos, dos.EFECTOS)

    def test_sin_historial(self) -> None:
        """Una primera publicación no presume conocer la huella precedente."""
        self.f.cliente.estado["ultimaActivacion"] = None
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.pausa.assert_not_called()

    def test_despliegue_anterior_distinto(self) -> None:
        """La misma versión de Cursos con otro despliegue previo no acredita una espera."""
        self.previa["deploymentIdCursos"] = dos.DEPLOYMENT_CURSOS
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.pausa.assert_not_called()

    def test_cambio_durante_la_espera(self) -> None:
        """Una pareja modificada durante la espera impide cerrar aunque la huella ya coincida."""
        self.pausa.side_effect = lambda _: self.f.servido["cursos"].update(deploymentId=dos.DEPLOYMENT_ANTERIOR_CURSOS)
        with self.assertRaises(ErrorActivacion):
            self.f.ejecutar()
        self.assertEqual(self.f.fase(), "promoviendo")
        self.assertEqual(self.f.efectos, dos.EFECTOS)

    def test_uuid_desconocido(self) -> None:
        """La construcción reobservada debe ser exactamente la nueva."""
        self.f.cliente.observar_construccion.side_effect = [dos.NUEVA, dos.ANTERIOR_CURSOS]
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.assertEqual(self.f.fase(), "promoviendo")
        self.assertEqual(self.f.efectos, dos.EFECTOS)

    def test_reserva_repetida_no_hereda_la_espera(self) -> None:
        """Aunque la pareja coincida, un permiso repetido no vincula esta lectura a la reserva."""
        self.f.cliente.repetir = "reservar"
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.pausa.assert_not_called()
        self.assertEqual(self.f.efectos, dos.EFECTOS)

    def _cambiar_principal(self) -> None:
        self.f.servido["principal"] = {"versionId": REVISION, "deploymentId": DESPLIEGUE}

    def test_cambio_de_revision_con_los_mismos_bytes(self) -> None:
        """El principal nuevo acredita antes de toda subida la huella ya confirmada y su UUID."""
        self._cambiar_principal()
        f = self.f

        def responder(url: str, token: str, _plazo: float, *, limite_get: int) -> dict:
            self.assertEqual(f.fase(), "preparada")
            self.assertEqual(f.efectos, [])
            self.assertEqual(url, f.config.origen_publico + RUTA_PRUEBA_MANIFIESTO)
            self.assertEqual(token, "oidc-sintetico")
            self.assertGreater(limite_get, 0)
            return PRUEBA

        f.cliente._pedir.side_effect = responder
        f.cliente.observar_construccion.side_effect = [REVISION, dos.NUEVA, dos.NUEVA]
        self.assertEqual(f.ejecutar()["fase"], "confirmada")
        f.cliente._token.assert_called_once()
        f.cliente._pedir.assert_called_once()
        self.assertEqual(self.pausa.call_args_list, [call(2), call(2)])
        self.assertEqual(f.efectos, dos.EFECTOS)
        self.assertEqual(f.cliente.pasos, dos.RECORRIDO)

    def test_revision_anterior_con_otra_autoridad_y_un_corte(self) -> None:
        """El GET usa la autoridad administrativa y el plazo inicial, incluso al cambiar de revisión."""
        self._cambiar_principal()
        f = self.f
        anterior = "e" * 40
        self.assertNotEqual(anterior, dos.base.CODIGO)
        self.previa["trabajo"]["confianza"] = {"sha": anterior, "workflowSha": anterior}
        for clave in ("generacion", "artefacto"):
            self.previa["evidencia"][clave]["revisionCodigo"] = anterior
        f.cliente._origen = "https://privado.example"
        self.assertNotEqual(f.config.origen_publico, f.cliente._origen)
        f.cliente._token.side_effect = ["primero", "segundo"]
        f.cliente._pedir.side_effect = [ReadTimeoutError(None, "/", "corte"), PRUEBA]
        self.assertEqual(f.ejecutar()["fase"], "confirmada")
        primera, segunda = f.cliente._pedir.call_args_list
        self.assertEqual(primera.args[0], f.cliente._origen + RUTA_PRUEBA_MANIFIESTO)
        self.assertEqual(primera.args[0], segunda.args[0])
        self.assertEqual(primera.args[2], segunda.args[2])
        self.assertEqual([primera.args[1], segunda.args[1]], ["primero", "segundo"])
        self.assertEqual(f.efectos, dos.EFECTOS)
        self.assertEqual(f.cliente.pasos, dos.RECORRIDO)

    def test_corte_persistente_antes_de_subir(self) -> None:
        """Dos cortes agotan los GET sin subir ni promover versiones."""
        self._cambiar_principal()
        self.f.cliente._pedir.side_effect = ReadTimeoutError(None, "/", "corte")
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.assertEqual(self.f.cliente._pedir.call_count, 2)
        self.assertEqual(self.f.efectos, [])
        self.assertEqual(self.f.fase(), "preparada")

    def test_cambio_de_revision_con_huella_ajena(self) -> None:
        """Una respuesta autenticada de otra huella no acredita el cambio de revisión."""
        self._cambiar_principal()
        self.f.cliente._pedir.side_effect = [{**PRUEBA, "sha256ManifiestoWeb": AJENA}]
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.assertEqual(self.f.efectos, [])
        self.assertEqual(self.f.fase(), "preparada")
        self.pausa.assert_not_called()

    def test_cambio_de_revision_con_version_antigua(self) -> None:
        """El UUID de la confirmación previa no sustituye al que sirve ahora el proveedor."""
        self._cambiar_principal()
        self.f.cliente._pedir.side_effect = [{**PRUEBA, "versionId": dos.ANTERIOR}]
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.assertEqual(self.f.efectos, [])
        self.pausa.assert_not_called()

    def test_cambio_de_revision_con_corte(self) -> None:
        """Un GET cortado impide publicar y nunca se repite por su cuenta."""
        self._cambiar_principal()
        self.f.cliente._pedir.side_effect = TimeoutError()
        with self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.assertEqual(self.f.efectos, [])
        self.f.cliente._pedir.assert_called_once()
        self.pausa.assert_not_called()

    def test_despliegue_de_cursos_cambia_durante_la_prueba_oidc(self) -> None:
        """Se exige la misma pareja justo después de la lectura privada y antes de los efectos."""
        self._cambiar_principal()

        def cambio(*_args: object, **_kwargs: object) -> dict:
            self.f.servido["cursos"]["deploymentId"] = dos.DEPLOYMENT_CURSOS
            return PRUEBA

        self.f.cliente._pedir.side_effect = cambio
        with self.assertRaises(ErrorActivacion):
            self.f.ejecutar()
        self.assertEqual(self.f.efectos, [])
        self.pausa.assert_not_called()

    def test_promocion_ya_servida(self) -> None:
        """Si la versión ya se sirve tras subir, no se presume una transición de la pareja."""
        proveedor = self.f.proveedor

        def operar(adaptador: object, operacion: str, *, servicio: str, **campos: object) -> dict:
            respuesta = proveedor(adaptador, operacion, servicio=servicio, **campos)
            if (operacion, servicio) == ("subir", "principal"):
                self.f.servido["principal"] = {"deploymentId": dos.DEPLOYMENT, "versionId": dos.NUEVA}
            return respuesta

        with patch.object(dos.modulo.AdaptadorVersiones, "operar", operar), self.assertRaises(ErrorMantenimiento):
            self.f.ejecutar()
        self.pausa.assert_not_called()
        self.assertEqual(self.f.efectos, dos.EFECTOS[:-1])

    def test_version_anterior_antes_y_despues_de_la_web(self) -> None:
        """Las versiones solo esperan el plazo corto y la huella conserva su ventana independiente."""
        self.f.cliente.observar_construccion.side_effect = [dos.ANTERIOR, dos.NUEVA, dos.ANTERIOR, dos.NUEVA]
        self.assertEqual(self.f.ejecutar()["fase"], "confirmada")
        self.assertEqual(self.pausa.call_args_list, [call(2)] * 3)
        self.assertEqual(self.f.efectos, dos.EFECTOS)
