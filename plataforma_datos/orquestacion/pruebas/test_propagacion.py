"""Desfase entre la API y la web en la promoción intermedia de dos ranuras."""

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, call, patch

from plataforma_datos.orquestacion import diario_mantenimiento as diario
from plataforma_datos.orquestacion import propagacion
from plataforma_datos.orquestacion.activacion_ranuras import preparar_intermedia
from plataforma_datos.orquestacion.adaptador_ranuras import AdaptadorRanuras
from plataforma_datos.orquestacion.contrato_activacion import ErrorActivacion
from plataforma_datos.orquestacion.pruebas.test_activacion_ranuras import (
    ANCLA,
    CURSOS,
    DEPLOYMENT,
    DEPLOYMENT_NUEVO,
    NUEVA,
    REFERENCIA,
    VERSION,
    Autoridad,
)

AJENA = "00000000-0000-0000-0000-000000000009"


def estado(version: str = NUEVA, despliegue: str = DEPLOYMENT_NUEVO, porcentaje: int = 100) -> dict:
    """Forma de una respuesta del proveedor.

    Returns:
        Tráfico observado y despliegue.
    """
    return {"deploymentId": despliegue, "versiones": [{"versionId": version, "porcentaje": porcentaje}]}


class PropagacionTest(unittest.TestCase):
    """El único permiso extra es volver a leer. Los servicios y el manifiesto deben seguir cuadrando."""

    def setUp(self) -> None:
        """Simula las fronteras de red y reloj y conserva el supervisor y el adaptador reales."""
        self.autoridad = Autoridad()
        self.autoridad.progreso.update(
            fase="promoviendo-intermedio",
            revision=3,
            versionIntermedia=NUEVA,
            ultimoPaso={"tipo": "promoviendo-intermedio"},
        )
        self.base = SimpleNamespace(
            configuracion=SimpleNamespace(origen_publico="https://ejemplo.test"), operar=Mock(return_value=estado())
        )
        self.web = SimpleNamespace(observar_construccion=Mock(), comprobar_manifiesto_web=Mock())
        self.adaptador = AdaptadorRanuras(self.base, Path(), ANCLA, {}, (self.web, "c" * 64))
        self.reloj = self.enterContext(patch.object(propagacion, "time"))
        self.reloj.monotonic.return_value = 10

    def _preparar(self) -> None:
        preparar_intermedia(self.autoridad, self.adaptador, REFERENCIA, ANCLA, CURSOS)

    def test_control_responde_antes_que_la_web(self) -> None:
        """Una o varias lecturas del ancla, incluso en la segunda comprobación, no duplican la promoción."""
        for n in range(len(propagacion.PAUSAS_S) + 1):
            with self.subTest(esperas=n):
                web = Mock(side_effect=[VERSION] * n + [NUEVA])
                self.web.observar_construccion = web
                self.base.operar.reset_mock()
                self.reloj.sleep.reset_mock()
                self.web.comprobar_manifiesto_web.reset_mock()
                self.assertEqual(self.adaptador.observar_intermedio(NUEVA, CURSOS), DEPLOYMENT_NUEVO)
                lecturas = [call("estado", servicio="principal"), call("estado", servicio="cursos")]
                self.assertEqual(self.base.operar.call_args_list, lecturas * (2 if n else 1))
                self.assertEqual(self.reloj.sleep.call_args_list, [call(s) for s in propagacion.PAUSAS_S[:n]])
                self.assertEqual(web.call_args_list, [call()] + [call(plazo=10 + propagacion.PLAZO_S)] * n)
                self.web.comprobar_manifiesto_web.assert_called_once_with(
                    "https://ejemplo.test", "c" * 64, version_id=NUEVA, reintentar_version=True
                )

    def test_dos_comprobaciones_y_una_sonda(self) -> None:
        """Se acredita la intermedia, se vuelve a verificar y solo entonces se prueba el paquete de reserva."""
        self.web.observar_construccion.side_effect = [VERSION, NUEVA, VERSION, VERSION, NUEVA]
        self._preparar()
        self.assertEqual(self.autoridad.progreso["fase"], "principal-intermedio-confirmado")
        self.assertEqual(self.autoridad.sondas, 1)
        self.assertEqual(self.web.comprobar_manifiesto_web.call_count, 2)
        self.assertEqual(self.reloj.sleep.call_count, 3)
        self.assertEqual(
            self.base.operar.call_args_list,
            [call("estado", servicio="principal"), call("estado", servicio="cursos")] * 4,
        )

    def test_ajena_antes_o_durante_la_espera_y_errores_de_transporte(self) -> None:
        """Se corta inmediatamente al ver otra versión o perder la respuesta."""
        for pasos, error in (
            ([AJENA], ErrorActivacion),
            ([VERSION, AJENA], ErrorActivacion),
            ([VERSION, OSError()], OSError),
        ):
            with self.subTest(lecturas=pasos):
                web = Mock(side_effect=[*pasos, NUEVA])
                self.web.observar_construccion = web
                with self.assertRaises(error):
                    self._preparar()
                self.assertEqual(web.call_count, len(pasos))
                self.assertEqual(self.autoridad.progreso["fase"], "promoviendo-intermedio")
                self.assertEqual(self.autoridad.sondas, 0)
                self.web.comprobar_manifiesto_web.assert_not_called()

    def test_lectura_tardia_no_cuenta(self) -> None:
        """Ni una versión correcta llegada fuera del plazo permite confirmar."""
        self.web.observar_construccion.side_effect = [VERSION, NUEVA]
        self.reloj.monotonic.side_effect = [0, 0, 2, propagacion.PLAZO_S]
        with self.assertRaises(ErrorActivacion):
            self._preparar()
        self.assertEqual(self.web.observar_construccion.call_count, 2)
        self.web.comprobar_manifiesto_web.assert_not_called()
        self.assertEqual(self.autoridad.sondas, 0)

    def test_anterior_persistente_y_recuperacion(self) -> None:
        """Al agotar las lecturas solo puede reanudarse observando lo servido y sin repetir efectos."""
        self.web.observar_construccion.return_value = VERSION
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / "privado.jsonl"
            with diario.abrir(ruta, {}, consola=False), self.assertRaises(ErrorActivacion):
                self._preparar()
            texto = ruta.read_text()
        eventos = [json.loads(linea) for linea in texto.splitlines()]
        self.assertEqual(eventos[-1]["causa"], "version-anterior-persistente")
        self.assertNotIn(VERSION, texto)
        self.assertNotIn(NUEVA, texto)
        self.assertEqual(self.autoridad.sondas, 0)
        self.assertEqual(self.web.observar_construccion.call_count, 1 + len(propagacion.PAUSAS_S))
        self.assertEqual(self.autoridad.progreso["fase"], "promoviendo-intermedio")
        self.web.observar_construccion.return_value = NUEVA
        self._preparar()
        self.assertEqual(self.autoridad.sondas, 1)
        self.assertTrue(all(op.args == ("estado",) for op in self.base.operar.call_args_list))

    def test_servicios_distintos_o_trafico_parcial(self) -> None:
        """Ningún cambio de versión o despliegue en ninguno de los servicios se acredita al volver a leer."""
        for distinto in [estado(AJENA), estado(despliegue=DEPLOYMENT), estado(porcentaje=40)]:
            for posicion in range(4):
                with self.subTest(distinto=distinto, posicion=posicion):
                    respuestas = [estado()] * 4
                    respuestas[posicion] = distinto
                    self.base.operar.side_effect = respuestas
                    self.web.observar_construccion.side_effect = [VERSION, NUEVA]
                    with self.assertRaises(ErrorActivacion):
                        self._preparar()
                    self.assertEqual(self.autoridad.progreso["fase"], "promoviendo-intermedio")
                    self.web.comprobar_manifiesto_web.assert_not_called()
                    self.assertEqual(self.autoridad.sondas, 0)

    def test_manifiesto_no_valido(self) -> None:
        """Una respuesta correcta de versión no basta para aceptar otro manifiesto."""
        self.web.observar_construccion.side_effect = [VERSION, NUEVA]
        self.web.comprobar_manifiesto_web.side_effect = ErrorActivacion("huella")
        with self.assertRaises(ErrorActivacion):
            self._preparar()
        self.web.comprobar_manifiesto_web.assert_called_once()
        self.assertEqual(self.autoridad.progreso["fase"], "promoviendo-intermedio")
        self.assertEqual(self.autoridad.sondas, 0)
