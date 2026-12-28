"""Cortes del GET público durante la rotación, simulados en la última frontera anterior al socket."""

import hashlib
import json
import socket
import ssl
import unittest
from unittest.mock import patch

from urllib3.exceptions import ConnectTimeoutError, NewConnectionError, ProtocolError, ReadTimeoutError, SSLError

from plataforma_datos.comun.ritmo_adaptativo import PlazoSinEnvio
from plataforma_datos.orquestacion import cliente_mantenimiento as cliente
from plataforma_datos.orquestacion import transporte_mantenimiento as transporte
from plataforma_datos.orquestacion.pruebas import test_cliente_mantenimiento as banco
from plataforma_datos.orquestacion.pruebas import test_rotacion_almacen as rotacion

CUERPO = b"manifiesto del ensayo"
HUELLA = hashlib.sha256(CUERPO).hexdigest()
CORRECTA = (200, CUERPO, {})


def agotado() -> ReadTimeoutError:
    """Simula el agotamiento de los 50 segundos de espera de cabeceras.

    Returns:
        Fallo local del transporte, sin URL real.
    """
    return ReadTimeoutError(None, cliente.RUTA_MANIFIESTO_WEB, "espera agotada")


class PruebaHuellaRotacion(unittest.TestCase):
    """Los reintentos de la rotación no alcanzan a los envíos ni a OIDC."""

    def setUp(self) -> None:
        """Reutiliza el transporte interceptado y su reloj."""
        self.b = banco.PruebaClienteMantenimiento()
        self.addCleanup(self.b.doCleanups)
        self.b.setUp()
        self.cliente = self.b.instancia
        self.enterContext(patch.object(cliente.time, "monotonic", side_effect=lambda: self.b.instante))

    def test_rotacion_sana_descarta_conexiones_de_inicio(self) -> None:
        """Tras la rotación ni la identidad ni el resultado reutilizan los sockets de inicio."""
        self.b.exito()
        self.b.pasos.extend([CORRECTA, CORRECTA])
        self.b.exito(banco.JWT_DOS)
        self.cliente.confirmar_inicio(banco.ID, 1, "actualizar-datos")
        self.assertEqual(self.cliente.huella_publicada(), HUELLA)
        self.b.dormir(600)
        self.assertEqual(self.cliente.huella_publicada(), HUELLA)
        self.b.dormir(3600)
        self.cliente.enviar_resultado(banco.RECIBO)
        self.assertEqual([p["metodo"] for p in self.b.peticiones], ["GET", "POST", "GET", "GET", "GET", "POST"])
        self.assertEqual(len({id(c.args[0]) for c in self.b.http.call_args_list}), 6)

    def test_pausa_y_timeout_no_reutilizan_la_conexion_ni_el_plazo(self) -> None:
        """Las dos lecturas omiten autorización y disponen de TLS y conexiones propias."""
        self.b.exito()
        self.b.pasos.extend([agotado(), CORRECTA])
        self.b.exito(banco.JWT_DOS)
        self.cliente.confirmar_inicio(banco.ID, 1, "actualizar-datos")
        self.b.dormir(600)

        tras_confirmar = len(self.b.peticiones)

        def con_espera(
            pool: banco.HTTPConnectionPool, conexion: banco.HTTPConnection, metodo: str, url: str, **opciones: object
        ) -> banco.HTTPResponse:
            if len(self.b.peticiones) == tras_confirmar:
                self.b.dormir(cliente.LECTURA_S)
            return self.b.atender(pool, conexion, metodo, url, **opciones)

        self.b.http.side_effect = con_espera
        self.assertEqual(self.cliente.huella_publicada(), HUELLA)
        self.cliente.enviar_resultado(banco.RECIBO)
        self.assertEqual([p["metodo"] for p in self.b.peticiones], ["GET", "POST", "GET", "GET", "GET", "POST"])
        primera, segunda = self.b.peticiones[2:4]
        self.assertEqual(primera["timeout"].total, cliente.PLAZO_FASE_S)
        self.assertEqual(segunda["timeout"].total, cliente.PLAZO_FASE_S - cliente.LECTURA_S - 2)
        llamadas = self.b.http.call_args_list
        # La lectura aislada también retira las conexiones de la fase de inicio.
        self.assertIsNot(llamadas[0].args[0], llamadas[4].args[0])
        self.assertIsNot(llamadas[1].args[0], llamadas[5].args[0])
        self.assertIsNot(llamadas[2].args[0], llamadas[3].args[0])
        for llamada, peticion in zip(llamadas[2:4], [primera, segunda], strict=True):
            self.assertIsNot(llamada.args[0], llamadas[1].args[0])
            self.assertEqual(llamada.args[0].cert_reqs, ssl.CERT_REQUIRED)
            self.assertTrue(llamada.args[0].conn_kw["ssl_context"].check_hostname)
            self.assertNotIn("Authorization", peticion["headers"])
            self.assertIsNone(peticion["body"])
            self.assertEqual(peticion["url"], cliente.RUTA_MANIFIESTO_WEB)
            self.assertEqual(peticion["host"], "panel.example.test")
        self.assertTrue(all(c.closed for c in self.b.cuerpos))

    def test_cierre_no_reabre_el_transporte(self) -> None:
        """Un cliente cerrado no crea conexiones nuevas."""
        self.cliente.close()
        with self.assertRaises(cliente.ErrorMantenimiento):
            self.cliente.huella_publicada()
        self.assertFalse(self.b.peticiones)

    def _dos_esperas(self, ultima: float) -> None:
        self.b.pasos.extend([agotado(), agotado(), CORRECTA])

        def con_espera(
            pool: banco.HTTPConnectionPool, conexion: banco.HTTPConnection, metodo: str, url: str, **opciones: object
        ) -> banco.HTTPResponse:
            self.b.dormir(ultima if self.b.pasos[len(self.b.peticiones)] == CORRECTA else cliente.LECTURA_S)
            return self.b.atender(pool, conexion, metodo, url, **opciones)

        self.b.http.side_effect = con_espera

    def test_dos_cortes_comparten_el_plazo_y_el_turno(self) -> None:
        """Caben 50 + 2 + 50 + 2 segundos y quedan seis para el último GET."""
        self._dos_esperas(5)
        self.assertEqual(self.cliente.huella_publicada(), HUELLA)
        self.assertEqual(self.b.instante, 109)
        self.assertEqual([p["metodo"] for p in self.b.peticiones], ["GET"] * 3)
        self.assertEqual(len({id(c.args[0]) for c in self.b.http.call_args_list}), 3)
        limites = [p["timeout"] for p in self.b.peticiones]
        self.assertEqual([t.total for t in limites], [110, 58, 6])
        self.assertEqual([t.connect_timeout for t in limites], [5, 5, 5])
        for limite in limites:
            limite.start_connect()
        self.assertEqual([t.read_timeout for t in limites], [50, 50, 6])

    def test_rechaza_huella_tardia_incluso_si_coincide(self) -> None:
        """La respuesta final justo al agotarse la fase ya no cuenta."""
        self._dos_esperas(6)
        with self.assertRaises(cliente.ServidorSinRespuesta):
            self.cliente.huella_publicada()
        self.assertEqual(self.b.instante, cliente.PLAZO_FASE_S)
        self.assertTrue(all(c.closed for c in self.b.cuerpos))

    def test_tercer_timeout_agota_los_intentos(self) -> None:
        """Tres cortes consecutivos no conceden una cuarta lectura."""
        self.b.pasos.extend([agotado(), agotado(), agotado()])
        with self.assertRaises(ReadTimeoutError):
            self.cliente.huella_publicada()
        self.assertEqual(len(self.b.peticiones), 3)

    def test_reposo_desde_la_devolucion_en_todo_el_cliente(self) -> None:
        """Un socket aparentemente sano se descarta al llegar a los 30 s de reposo."""
        for segundos, cerrado in ((29, False), (30, True), (600, True)):
            with self.subTest(segundos=segundos), transporte._Pool("prueba.invalid") as pool:
                conexion = pool._get_conn()
                emisor, receptor = socket.socketpair()
                with emisor, receptor:
                    conexion.sock = emisor
                    self.b.dormir(50)
                    pool._put_conn(conexion)
                    self.b.dormir(segundos)
                    self.assertTrue(conexion.is_connected)
                    siguiente = pool._get_conn()
                    self.assertIs(siguiente, conexion)
                    self.assertEqual(siguiente.is_closed, cerrado)
                    self.assertEqual(emisor.fileno() < 0, cerrado)
                    pool._put_conn(siguiente)

    def test_reposo_breve_respeta_el_cierre_del_servidor(self) -> None:
        """El umbral local no anula la detección de desconexión de urllib3."""
        with transporte._Pool("prueba.invalid") as pool:
            conexion = pool._get_conn()
            emisor, receptor = socket.socketpair()
            with emisor, receptor:
                conexion.sock = emisor
                pool._put_conn(conexion)
                receptor.close()
                self.assertTrue(pool._get_conn().is_closed)

    def test_esperar_el_turno_del_reintento_excederia_el_plazo(self) -> None:
        """La pausa fija que ya no cabe impide la segunda petición."""
        self.b.pasos.append(agotado())
        with patch.object(cliente, "PLAZO_FASE_S", 1), self.assertRaises(PlazoSinEnvio):
            self.cliente.huella_publicada()
        self.assertEqual(len(self.b.peticiones), 1)
        self.assertFalse(self.b.esperas)

    def test_error_de_lectura_tras_el_primer_bloque(self) -> None:
        """Descarta los bytes parciales y comienza la segunda huella desde cero."""
        self.b.pasos.extend([(200, b"a" * (cliente.TAM_BLOQUE + 1), {}), CORRECTA])
        with patch.object(banco.HTTPResponse, "read1", autospec=True) as bloque:
            bloque.side_effect = [b"a" * cliente.TAM_BLOQUE, agotado(), CUERPO, b""]
            self.assertEqual(self.cliente.huella_publicada(), HUELLA)
        self.assertTrue(all(c.closed for c in self.b.cuerpos))

    def test_reintento_con_datos_invalidos_no_autoriza(self) -> None:
        """El segundo GET conserva los controles sobre la respuesta y no provoca una tercera petición."""
        self.b.pasos.extend([agotado(), (200, CUERPO, {"content-encoding": "gzip"})])
        with self.assertRaises(cliente.ErrorMantenimiento):
            self.cliente.huella_publicada()
        self.assertEqual(len(self.b.peticiones), 2)
        self.assertTrue(all(c.closed for c in self.b.cuerpos))

    def test_confirmacion_no_hereda_el_reintento_de_rotacion(self) -> None:
        """El cotejo de activación conserva su propio contrato de confirmación."""
        self.b.pasos.append(agotado())
        with self.assertRaises(cliente.ServidorSinRespuesta):
            self.cliente.comprobar_manifiesto_web(banco.ORIGEN, HUELLA)
        self.assertEqual(len(self.b.peticiones), 1)

    def test_cortes_identificados(self) -> None:
        """Una desconexión identificada y un timeout de conexión admiten un reintento."""
        for fallo in (ProtocolError("corte", ConnectionResetError()), ConnectTimeoutError()):
            with self.subTest(fallo=type(fallo)):
                self.b.pasos.extend([fallo, CORRECTA])
                self.assertEqual(self.cliente.huella_publicada(), HUELLA)

    def test_errores_no_transitorios_no_reintentan(self) -> None:
        """El GET no repite rechazos, datos inválidos, TLS, DNS o fallos de protocolo sin corte identificado."""
        for fallo in (SSLError(), ProtocolError("inválido"), NewConnectionError(None, "sin conexión")):
            with self.subTest(fallo=type(fallo)), self.assertRaises(type(fallo)):
                self.b.pasos.append(fallo)
                self.cliente.huella_publicada()
        for respuesta in (
            (403, b"", {"x-faro-portal": "privado"}),
            (503, b"", {}),
            (307, b"", {"location": "https://ajeno.test"}),
            (200, b"", {}),
            (200, CUERPO, {"content-encoding": "gzip"}),
            (200, CUERPO, {"content-length": str(cliente.MAX_MANIFIESTO_WEB_BYTES + 1)}),
        ):
            with self.subTest(estado=respuesta[0]), self.assertRaises(cliente.ErrorMantenimiento):
                self.b.pasos.append(respuesta)
                self.cliente.huella_publicada()
        self.assertEqual(len(self.b.peticiones), len(self.b.pasos))

    def test_rotacion_no_repite_escrituras_tras_un_corte(self) -> None:
        """Simula un timeout en la barrera tras diez minutos de restauración."""
        r = rotacion.PruebaRotacion()
        self.addCleanup(r.doCleanups)
        r.setUp()

        def restaurar(*_args: object) -> rotacion.Alcance:
            self.b.dormir(600)
            return rotacion.PLAN

        r.probar.side_effect = restaurar
        self.b.pasos.extend([CORRECTA, agotado(), CORRECTA, CORRECTA, CORRECTA])
        with patch.object(r.s, "cambiar", wraps=r.s.cambiar) as cambiar:
            rotacion.giro.ejecutar(r.s, self.cliente.huella_publicada, rotacion.HOY)
        self.assertEqual(
            [c.args[0] for c in cambiar.call_args_list],
            [rotacion.giro.SALDO, rotacion.giro.PUBLICACIONES, rotacion.giro.SALDO],
        )
        self.assertCountEqual(r.s.borrados, [rotacion.INDICE, rotacion.CADUCADO, rotacion.ANTIGUA])
        self.assertTrue(json.loads(r.s.leer(rotacion.giro.SALDO)[0])["habilitado"])

    def test_barrera_de_rotacion_intacta(self) -> None:
        """Una huella distinta o los tres cortes mantienen la pausa sin retirar ninguna pieza."""
        for respuestas, excepcion in (([(200, b"otra", {})], ValueError), ([agotado(), agotado()], ReadTimeoutError)):
            with self.subTest(error=excepcion):
                r = rotacion.PruebaRotacion()
                self.addCleanup(r.doCleanups)
                r.setUp()
                self.b.pasos.extend([CORRECTA, agotado(), *respuestas])
                with self.assertRaises(excepcion):
                    rotacion.giro.ejecutar(r.s, self.cliente.huella_publicada, rotacion.HOY)
                self.assertFalse(json.loads(r.s.leer(rotacion.giro.SALDO)[0])["habilitado"])
                self.assertFalse(r.s.borrados)
