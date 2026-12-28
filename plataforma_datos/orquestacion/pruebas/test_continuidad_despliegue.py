"""Una activación confirmada debe poder servir de ancla al ciclo de datos siguiente."""

import unittest
from types import SimpleNamespace
from unittest.mock import Mock, call, patch

from plataforma_datos.orquestacion.activacion import _confirmar
from plataforma_datos.orquestacion.contrato_activacion import ErrorActivacion
from plataforma_datos.orquestacion.planificacion_ranuras import anclar_anterior, planificar
from plataforma_datos.orquestacion.pruebas.test_activacion_ranuras import (
    ANTERIOR,
    CURSOS,
    DEPLOYMENT,
    DEPLOYMENT_NUEVO,
    NUEVA,
)
from plataforma_datos.orquestacion.pruebas.test_ciclo_dos_ranuras import EVIDENCIA, FINAL, ConsumidorSimulado

PRINCIPAL = {"deploymentId": DEPLOYMENT_NUEVO, "versiones": [{"versionId": FINAL, "porcentaje": 100}]}
ACTIVO = {"deploymentId": CURSOS["deploymentId"], "versiones": [{"versionId": CURSOS["versionId"], "porcentaje": 100}]}
DISTINTO = {**ACTIVO, "deploymentId": DEPLOYMENT}


class ContinuidadDespliegueTest(unittest.TestCase):
    """Pruebas de confirmación por observación, sin respuesta de la orden de despliegue."""

    def setUp(self) -> None:
        """Simula el instante anterior a la confirmación final."""
        self.consumidor = ConsumidorSimulado()
        self.consumidor.estado["ultimaActivacion"] = {
            "fase": "promoviendo",
            "versionId": FINAL,
            "versionIdCursos": CURSOS["versionId"],
            "deploymentIdCursos": CURSOS["deploymentId"],
            "evidencia": EVIDENCIA,
        }
        self.consumidor.configuracion = SimpleNamespace(origen_publico="https://ejemplo.invalid")
        self.consumidor.cliente = SimpleNamespace(
            observar_construccion=Mock(return_value=FINAL), comprobar_manifiesto_web=Mock()
        )
        self.base = SimpleNamespace(operar=Mock())
        self.lecturas = [call("estado", servicio="cursos"), call("estado", servicio="principal")]

    def _cerrar(self) -> None:
        _confirmar(self.consumidor, self.base, version_intermedia=lambda: NUEVA, sha_web_anterior="9" * 64)

    def test_pareja_exacta_admite_siguiente_ciclo_sin_repetir_promocion(self) -> None:
        """El mismo par de despliegues permite volver de B a A en el ciclo siguiente."""
        self.base.operar.side_effect = [ACTIVO, PRINCIPAL] * 2
        self._cerrar()
        self.assertEqual(self.base.operar.call_args_list, self.lecturas * 2)
        ancla = anclar_anterior(self.consumidor.actual, PRINCIPAL, ACTIVO, FINAL, b"export const ranuraActiva = 'B';\n")
        plan = planificar(ancla, PRINCIPAL, ANTERIOR)
        self.assertEqual((plan["accion"], plan["activa"], plan["reserva"]), ("preparar", "B", "A"))

    def test_misma_version_otro_despliegue_impide_cerrar_en_cada_lectura(self) -> None:
        """Valida Cursos antes y después de esperar la propagación y al terminar la lectura del manifiesto."""
        for cambia in range(3):
            with self.subTest(lectura=cambia):
                self.consumidor.cliente.observar_construccion.side_effect = [NUEVA, FINAL]
                estados = [ACTIVO, PRINCIPAL] * 3
                estados[cambia * 2] = DISTINTO
                self.base.operar.reset_mock()
                self.base.operar.side_effect = estados
                with patch("plataforma_datos.orquestacion.propagacion.time.sleep"), self.assertRaises(ErrorActivacion):
                    self._cerrar()
                self.assertEqual(self.consumidor.actual["fase"], "promoviendo")
                self.assertEqual(self.base.operar.call_args_list, self.lecturas * cambia + self.lecturas[:1])

    def test_identidad_ausente_impide_cierre(self) -> None:
        """La pérdida del identificador conservado no equivale a una coincidencia."""
        self.base.operar.side_effect = [ACTIVO, PRINCIPAL] * 2
        del self.consumidor.actual["deploymentIdCursos"]
        with self.assertRaises(ErrorActivacion):
            self._cerrar()
        self.assertEqual(self.consumidor.actual["fase"], "promoviendo")
        self.assertEqual(self.base.operar.call_args_list, self.lecturas[:1])

    def test_ruta_nativa_sin_ranuras_conserva_su_contrato(self) -> None:
        """La confirmación nativa sigue admitiendo un redespliegue manual de la misma versión."""
        self.base.operar.side_effect = [DISTINTO, PRINCIPAL]
        _confirmar(self.consumidor, self.base)
        self.assertEqual(self.consumidor.actual["fase"], "confirmada")
        self.assertEqual(self.base.operar.call_args_list, self.lecturas)
