"""Solo el workflow de mantenimiento en main y con exclusión puede iniciar el relevo."""

import unittest
from unittest.mock import Mock, patch

from plataforma_datos.orquestacion import ejecutar_mantenimiento as cli
from plataforma_datos.orquestacion import mantenimiento_acotado as mantenimiento
from plataforma_datos.orquestacion.pruebas.test_almacen_s3 import configuracion
from plataforma_datos.orquestacion.pruebas.test_presupuesto_almacen import LIMITE


class PruebaGuardas(unittest.TestCase):
    """Una ruta o un origen parecen válidos por separado y aun así pueden carecer de autorización."""

    def setUp(self) -> None:
        """Crea un entorno aislado que no contiene secretos."""
        self.entorno = {
            "GITHUB_REPOSITORY": "grupo/faro",
            "GITHUB_REF": "refs/heads/main",
            "GITHUB_WORKFLOW_REF": "grupo/faro/.github/workflows/actualizar.yml@refs/heads/main",
            "GITHUB_SHA": "f" * 40,
            "GITHUB_WORKFLOW_SHA": "f" * 40,
            "GITHUB_ACTIONS": "true",
            "GITHUB_EVENT_NAME": "workflow_dispatch",
            "GITHUB_RUN_ATTEMPT": "1",
            "FARO_ALMACEN_ACOTADO": "si",
            "FARO_ACTUALIZACION_ORIGEN": "https://faro.example",
        }
        self.config = configuracion(limite_bytes=LIMITE)

    def test_sin_exclusion_o_con_rama_distinta_no_se_abre_el_almacen(self) -> None:
        """Comprueba cada dato del despacho antes del primer acceso."""
        mantenimiento.validar(self.entorno, self.config, exigir_primer_intento=True)
        cambios = {
            "GITHUB_REPOSITORY": "otro/faro",
            "GITHUB_REF": "refs/heads/otro",
            "GITHUB_SHA": "b" * 40,
            "GITHUB_WORKFLOW_SHA": "a" * 40,
            "GITHUB_WORKFLOW_REF": "otro",
            "GITHUB_ACTIONS": "false",
            "GITHUB_EVENT_NAME": "pull_request",
            "GITHUB_RUN_ATTEMPT": "2",
            "FARO_ALMACEN_ACOTADO": "no",
        }
        for k, v in cambios.items():
            with self.subTest(k=k), self.assertRaises(ValueError):
                mantenimiento.validar({**self.entorno, k: v}, self.config, exigir_primer_intento=True)
        mantenimiento.validar({**self.entorno, "GITHUB_RUN_ATTEMPT": "2"}, self.config, exigir_primer_intento=False)
        with self.assertRaises(ValueError):
            mantenimiento.validar(self.entorno, configuracion(), exigir_primer_intento=True)
        mantenimiento.validar({}, configuracion(), exigir_primer_intento=True)

    def test_recuperar_una_activacion_no_vuelve_a_rotar_el_almacen(self) -> None:
        """La composición de la CLI permite recuperar el despliegue. Nunca inicia el motor ni la rotación."""
        argumentos = Mock(accion="recuperar", registro=None, dos_ranuras=False)
        entorno = {**self.entorno, "GITHUB_RUN_ATTEMPT": "2"}
        with (
            patch.object(cli, "configuracion_ejecucion", return_value=Mock(recuperacion_activacion=True)),
            patch.object(cli, "configuracion_privada", return_value=self.config),
            patch.object(cli, "AlmacenS3"),
            patch.object(cli, "ClienteMantenimientoGitHub"),
            patch.object(cli, "ConfiguracionActivacion"),
            patch.object(cli, "_archivar_registros"),
            patch.object(cli, "ejecutar_trabajo") as motor,
            patch.object(cli, "activar_trabajo", return_value={"fase": "confirmada"}) as activar,
            patch.object(mantenimiento, "preparar") as rotar,
        ):
            self.assertEqual(cli._ejecutar(argumentos, entorno), {"fase": "confirmada"})
            activar.assert_called_once()
            self.assertIs(activar.call_args.kwargs["recuperar"], True)
            motor.assert_not_called()
            rotar.assert_not_called()
            with self.assertRaises(ValueError):
                cli._ejecutar(argumentos, {**entorno, "GITHUB_REF": "refs/heads/otra"})
            activar.assert_called_once()

    def test_no_hay_escrituras_en_el_ensayo(self) -> None:
        """Incluso con toda la configuración, un ensayo no puede cambiar la reserva ni retirar objetos."""
        with (
            patch.object(mantenimiento, "validar"),
            patch.object(mantenimiento, "AlmacenRotacionS3") as adaptador,
            patch.object(mantenimiento, "ensayar") as prueba,
            patch.object(mantenimiento, "ejecutar") as ejecutar,
        ):
            cliente = Mock()
            mantenimiento.preparar(self.entorno, self.config, cliente, solo_lectura=True)
            prueba.assert_called_once()
            ejecutar.assert_not_called()
            transporte = adaptador.return_value.__enter__.return_value
            transporte.retirar.assert_not_called()
            transporte.cambiar.assert_not_called()
