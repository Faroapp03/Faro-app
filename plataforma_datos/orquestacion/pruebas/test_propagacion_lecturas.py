"""La versión anterior acreditada permite esperar, pero nunca confirma una publicación."""

import io
import json
import unittest
from contextlib import nullcontext
from unittest.mock import Mock, call, patch

from urllib3.response import HTTPResponse

from plataforma_datos.orquestacion import cliente_mantenimiento as cliente
from plataforma_datos.orquestacion import propagacion
from plataforma_datos.orquestacion.cliente_ranuras import ClienteRanuras
from plataforma_datos.orquestacion.contrato_activacion import ErrorActivacion
from plataforma_datos.orquestacion.pruebas.test_activacion_ranuras import NUEVA, REFERENCIA, VERSION
from plataforma_datos.orquestacion.pruebas.test_cliente_mantenimiento import CREDENCIAL, OIDC, ORIGEN
from plataforma_datos.orquestacion.pruebas.test_propagacion import AJENA

ESPERADA = {
    "versionId": NUEVA,
    "versionIdCursos": NUEVA,
    "huellaPaquete": "a" * 16,
    "sha256ManifiestoPaquete": "a" * 64,
    "sha256Artefacto": "b" * 64,
}
EXACTA = {"version": 1, **ESPERADA}
PREVIA = {**EXACTA, "versionId": VERSION}
CONFLICTO = {"error": "reserva_no_autorizada"}


def respuesta(datos: dict, estado: int = 200) -> HTTPResponse:
    """Prepara el cuerpo sin abrir sockets.

    Returns:
        Respuesta de transporte acotada.
    """
    cuerpo = json.dumps(datos).encode()
    return HTTPResponse(
        body=io.BytesIO(cuerpo),
        status=estado,
        preload_content=False,
        headers={"content-type": "application/json", "content-length": str(len(cuerpo))},
    )


class LecturasTest(unittest.TestCase):
    """Pruebas del cliente de la sonda y de la lectura que sigue a la propagación del manifiesto."""

    def setUp(self) -> None:
        """Aísla transporte, reloj y perfil, conservando el contrato de lectura."""
        self.enterContext(patch.object(cliente, "cabeceras_identidad", return_value={}))
        self.enterContext(patch.object(cliente, "turno_por_dominio", side_effect=lambda _url: nullcontext()))
        self.web = self.enterContext(cliente.ClienteMantenimientoGitHub(ORIGEN, OIDC, CREDENCIAL))
        self.http = self.enterContext(patch.object(self.web._http, "request"))
        # Aísla las pausas de propagación de las que hace Python al esperar a otros procesos.
        self.pausa = Mock(return_value=None)
        reloj = Mock(monotonic=propagacion.time.monotonic, sleep=self.pausa)
        self.enterContext(patch.object(propagacion, "time", reloj))
        self.ranuras = ClienteRanuras(self.web)
        self.revalidar = Mock()

    def _pasos(self, *lecturas: HTTPResponse) -> None:
        self.http.reset_mock()
        self.pausa.reset_mock()
        self.revalidar.reset_mock()
        self.http.side_effect = [
            parte
            for i, lectura in enumerate(lecturas)
            for parte in (respuesta({"value": f"prueba.{i}.firma"}), lectura)
        ]

    def _sonda(self) -> dict:
        return self.ranuras.comprobar_reserva(REFERENCIA, ESPERADA, version_anterior=VERSION, revalidar=self.revalidar)

    def test_sonda_oidc_fresca_y_revalidacion_solo_si_hubo_espera(self) -> None:
        """No se repite ningún efecto y cada GET usa un token nuevo."""
        for n in range(len(propagacion.PAUSAS_S) + 1):
            with self.subTest(esperas=n):
                self._pasos(*(respuesta(PREVIA) for _ in range(n)), respuesta(EXACTA))
                self.assertEqual(self._sonda(), EXACTA)
                self.assertEqual(self.revalidar.call_count, int(n > 0))
                self.assertEqual(self.pausa.call_args_list, [call(s) for s in propagacion.PAUSAS_S[:n]])
                peticiones = self.http.call_args_list
                self.assertEqual(len(peticiones), 2 * (n + 1))
                self.assertTrue(all(c.args[0] == "GET" and c.kwargs["body"] is None for c in peticiones))
                for i, peticion in enumerate(peticiones[1::2]):
                    self.assertEqual(peticion.kwargs["headers"]["Authorization"], f"Bearer prueba.{i}.firma")
                    self.assertEqual(peticion.args[1], peticiones[1].args[1])

    def test_conflicto_necesita_lectura_independiente_y_sonda_exacta(self) -> None:
        """El 409 del receptor real solo permite esperar si una segunda consulta identifica la anterior."""
        self._pasos(respuesta(CONFLICTO, 409), respuesta({"version": 1, "versionId": VERSION}), respuesta(EXACTA))
        self.assertEqual(self._sonda(), EXACTA)
        self.assertEqual(self.http.call_args_list[3].args[1], ORIGEN + cliente.RUTA_CONSTRUCCION)
        self.assertEqual(self.http.call_count, 6)
        self.pausa.assert_called_once_with(propagacion.PAUSAS_S[0])
        self.revalidar.assert_called_once_with()

    def test_conflicto_sin_prueba_o_rechazo_no_se_reintenta(self) -> None:
        """Una denegación, un 409 ajeno o una versión ya actual no conceden otro intento."""
        for anteriores in (
            [respuesta(CONFLICTO, 403)],
            [respuesta({"error": "otro"}, 409)],
            [respuesta({**CONFLICTO, "extra": 1}, 409)],
            [respuesta(CONFLICTO, 409), respuesta({"version": 1, "versionId": NUEVA})],
            [respuesta(CONFLICTO, 409), respuesta({"version": 1, "versionId": AJENA})],
        ):
            self._pasos(*anteriores, respuesta(EXACTA))
            with self.assertRaises(cliente.RechazoDelServidor):
                self._sonda()
            self.assertEqual(self.http.call_count, 2 * len(anteriores))
            self.pausa.assert_not_called()
            self.revalidar.assert_not_called()

    def test_sonda_sin_ancla_no_espera(self) -> None:
        """Ni la respuesta antigua ni un conflicto permiten deducir la versión previa."""
        for paso in (respuesta(PREVIA), respuesta(CONFLICTO, 409)):
            self._pasos(paso)
            with self.assertRaises(cliente.ErrorMantenimiento):
                self.ranuras.comprobar_reserva(REFERENCIA, ESPERADA)
            self.pausa.assert_not_called()

    def test_sonda_rechaza_cualquier_otro_desfase(self) -> None:
        """Una sola discrepancia, incluso durante la espera, detiene las lecturas."""
        for cambio in (
            {"versionId": AJENA},
            {"versionIdCursos": VERSION},
            {"version": True},
            {"extra": 1},
            {"huellaPaquete": "e" * 16},
            {"sha256ManifiestoPaquete": "a" * 63 + "b"},
            {"sha256Artefacto": "a" * 64},
        ):
            for n in (0, 1):
                self._pasos(*(respuesta(PREVIA) for _ in range(n)), respuesta({**PREVIA, **cambio}), respuesta(EXACTA))
                with self.subTest(cambio=cambio, n=n), self.assertRaises(cliente.ErrorMantenimiento):
                    self._sonda()
                self.assertEqual(self.http.call_count, 2 * (n + 1))
                self.assertEqual(self.pausa.call_count, n)
                self.revalidar.assert_not_called()

    def test_sonda_agota_espera_o_cambia_despliegue(self) -> None:
        """La versión antigua persistente y una pareja distinta tras la espera impiden promover."""
        n = len(propagacion.PAUSAS_S)
        self._pasos(*(respuesta(PREVIA) for _ in range(n + 1)), respuesta(EXACTA))
        with self.assertRaises(cliente.ErrorMantenimiento):
            self._sonda()
        self.assertEqual(self.pausa.call_count, n)
        self.assertEqual(self.http.call_count, 2 * (n + 1))
        self.revalidar.assert_not_called()
        self._pasos(respuesta(PREVIA), respuesta(EXACTA))
        self.revalidar.side_effect = ErrorActivacion("despliegue distinto")
        with self.assertRaises(ErrorActivacion):
            self._sonda()
        self.revalidar.assert_called_once_with()

    def _manifiesto(self, versiones: list, retorno: Mock) -> None:
        with (
            patch.object(self.web, "_huella_manifiesto_publico", side_effect=["c" * 64, "d" * 64]) as huella,
            patch.object(self.web, "observar_construccion", side_effect=versiones) as observar,
        ):
            try:
                self.web.comprobar_manifiesto_web(
                    ORIGEN,
                    "d" * 64,
                    version_id=NUEVA,
                    reintentar_version=True,
                    anterior=propagacion.ManifiestoAnterior("c" * 64, retorno),
                )
            finally:
                self.assertEqual(huella.call_count, 2)
                self.assertEqual(observar.call_count, len(versiones))
                self.assertTrue(all("plazo" in op.kwargs for op in observar.call_args_list))

    def test_version_tras_manifiesto_con_leer_diferido(self) -> None:
        """Después de obtener los bytes nuevos solo se repite la versión y se lee el comprobante una vez."""
        for n in range(len(propagacion.PAUSAS_S) + 1):
            self.pausa.reset_mock()
            retorno = Mock(return_value=VERSION)
            self._manifiesto([VERSION] * n + [NUEVA], retorno)
            self.assertEqual(retorno.call_count, int(n > 0))
            self.assertEqual(self.pausa.call_count, 1 + n)
        self.http.assert_not_called()

    def test_version_tras_manifiesto_ajena_persistente_o_fallida(self) -> None:
        """Ni la huella ya correcta ni la identificación previa justifican una lectura inválida."""
        for versiones in ([AJENA], [VERSION, AJENA], [VERSION] * 4, [VERSION, OSError()]):
            self.pausa.reset_mock()
            retorno = Mock(return_value=VERSION)
            with self.assertRaises(cliente.ErrorMantenimiento):
                self._manifiesto(versiones, retorno)
            retorno.assert_called_once_with()
            self.assertEqual(self.pausa.call_count, len(versiones))

    def test_no_acepta_lectura_tardia_ni_duerme_fuera_del_plazo(self) -> None:
        """El límite de la fase prevalece sobre la espera y sobre una respuesta correcta tardía."""
        for tiempos, pausas in (([0, 0, 0, 2, 9], 1), ([0, 0, 8], 0)):
            with patch.object(propagacion, "time") as reloj:
                reloj.monotonic.side_effect = tiempos
                leer = Mock(side_effect=[False, True])
                with self.assertRaises(cliente.ServidorSinRespuesta):
                    propagacion.comprobar_lectura(leer, 9, "version-intermedia")
                self.assertEqual(reloj.sleep.call_count, pausas)

    def test_solo_el_manifiesto_recibe_la_espera_larga(self) -> None:
        """Se comparten los noventa segundos entre pausas y lecturas del manifiesto."""
        self.assertEqual(propagacion.PAUSAS_S, (2, 4, 8))
        self.assertEqual(propagacion.PLAZO_S, 24)
        self.assertEqual(propagacion.PAUSAS_MANIFIESTO_S, (2, 4, 8, 16, 30))
        with patch.object(propagacion, "time") as reloj:
            reloj.monotonic.return_value = 10
            leer = Mock(side_effect=["a"] * 4 + ["b"])
            propagacion.esperar_manifiesto(leer, "b", "a", 130)
            self.assertEqual(leer.call_args_list, [call(100)] * 5)

    def test_manifiesto_correcto_tardio_o_sin_margen(self) -> None:
        """El tope total de fase puede acortar la ventana. Una respuesta en el límite ya llega tarde."""
        for limite, tiempos, pausas in [(120, [0, 0, 2, 90], 1), (12, [0, 0, 2, 12], 1), (2, [0, 0], 0)]:
            with self.subTest(limite=limite), patch.object(propagacion, "time") as reloj:
                reloj.monotonic.side_effect = tiempos
                leer = Mock(return_value="b")
                with self.assertRaises(cliente.ErrorMantenimiento):
                    propagacion.esperar_manifiesto(leer, "b", "a", limite)
                self.assertEqual(reloj.sleep.call_count, pausas)
                self.assertEqual(leer.call_count, pausas)
