"""Permisos exclusivos de la activación doble, sin proveedor ni red."""

import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from plataforma_datos.orquestacion.claves_almacen_s3 import _control
from plataforma_datos.orquestacion.configuracion_almacen_s3 import AlmacenS3Invalido
from plataforma_datos.orquestacion.contrato_activacion import ErrorActivacion
from plataforma_datos.orquestacion.errores_mantenimiento import ActivacionNoDisponible, ServidorSinRespuesta
from plataforma_datos.orquestacion.modo_activacion import _marca, fijar_modo
from plataforma_datos.orquestacion.ordenes_ranuras import FASES, Ordenes
from plataforma_datos.orquestacion.pruebas.test_almacen_trabajos import SOLICITUD, Memoria
from plataforma_datos.orquestacion.relectura_activacion import MARGEN_S, PAUSAS_S, reanudar

REF = {"solicitudId": SOLICITUD, "revisionReserva": 1, "runId": "123"}


class PermisoTest(unittest.TestCase):
    """Una creación exclusiva, confirmada por lectura, es el único permiso de emisión."""

    def setUp(self) -> None:
        """Simula el almacén condicional de una reserva."""
        self.almacen = Memoria()
        self.ordenes = Ordenes(self.almacen, REF, "a" * 64)

    def test_segundo_intento_y_colision(self) -> None:
        """Solo una orden por fase aunque ambos emisores vean el mismo 404."""
        otro = Ordenes(self.almacen, REF, "a" * 64)
        self.assertEqual(len(FASES), 6)
        for fase in FASES:
            self.assertFalse(otro.consumida(fase))
            self.assertFalse(self.ordenes.consumida(fase))
            self.ordenes.consumir(fase)
            with self.assertRaises(ErrorActivacion):
                otro.consumir(fase)
            self.assertTrue(otro.consumida(fase))
            with self.assertRaises(ErrorActivacion):
                Ordenes(self.almacen, REF, "b" * 64).consumida(fase)
        self.assertEqual(len(self.almacen.objetos), 6)

    def test_perdida_del_put_y_404_atrasado(self) -> None:
        """Aunque el GET posterior oculte el efecto, un segundo PUT choca."""
        fase = "promoviendo-cursos"
        clave, _ = self.ordenes._control(fase)
        self.almacen.corte = (clave, "despues")
        with self.assertRaises(OSError):
            self.ordenes.consumir(fase)
        self.almacen.corte = None
        with patch.object(self.almacen, "leer_control", return_value=None):
            self.assertFalse(self.ordenes.consumida(fase))
            with self.assertRaises(ErrorActivacion):
                self.ordenes.consumir(fase)

    def test_interrupcion_antes_del_put_y_despues(self) -> None:
        """Ni el error de escritura ni la lectura incompleta autorizan por sí mismos."""
        fase = "subiendo"
        clave, _ = self.ordenes._control(fase)
        self.almacen.corte = (clave, "antes")
        with self.assertRaises(OSError):
            self.ordenes.consumir(fase)
        self.almacen.corte = None
        self.assertFalse(self.ordenes.consumida(fase))
        with patch.object(self.almacen, "leer_control", return_value=None), self.assertRaises(ErrorActivacion):
            self.ordenes.consumir(fase)
        self.assertTrue(self.ordenes.consumida(fase))

    def test_transporte_cerrado(self) -> None:
        """El transporte solo admite las seis fases con sus referencias canónicas."""
        for fase in FASES:
            clave, _ = self.ordenes._control(fase)
            self.assertEqual(_control(clave), 8192)
            for invalida in (clave + "/otro", clave.replace(fase, "ajena"), clave.replace("/1/", "/0/")):
                with self.assertRaises(AlmacenS3Invalido):
                    _control(invalida)

    def test_marca_antigua_nunca_habilita_la_emision_pendiente(self) -> None:
        """El protocolo no se deduce de la ausencia de permisos en trabajos heredados."""
        configuracion = SimpleNamespace(estado={"ultimaActivacion": None}, referencia=lambda: REF)
        clave, contenido = _marca(REF, True)
        self.almacen.guardar_control(clave, contenido, None)
        self.assertFalse(fijar_modo(configuracion, self.almacen, doble=True, modo="recuperar"))
        nuevo = Memoria()
        self.assertTrue(fijar_modo(configuracion, nuevo, doble=True, modo="activar"))
        self.assertTrue(fijar_modo(configuracion, nuevo, doble=True, modo="recuperar"))


class RelecturaTest(unittest.TestCase):
    """Solo reanudan respuestas temporales explícitas de la propia ruta de activación."""

    def test_reanuda_con_tope(self) -> None:
        """Tras dos respuestas temporales consulta por última vez."""
        procesar = Mock(side_effect=[ActivacionNoDisponible(), ActivacionNoDisponible(), {"fase": "confirmada"}])
        with patch("time.sleep") as dormir:
            self.assertEqual(reanudar(procesar), {"fase": "confirmada"})
            self.assertEqual(tuple(llamada.args[0] for llamada in dormir.call_args_list), PAUSAS_S)
        procesar = Mock(side_effect=ActivacionNoDisponible())
        with patch("time.sleep"), self.assertRaises(ActivacionNoDisponible):
            reanudar(procesar)
        self.assertEqual(procesar.call_count, 3)

    def test_red_y_ambiguedad_detienen(self) -> None:
        """Una red caída, un plazo, otro rechazo o un acuse ilegible no se tratan como HTTP transitorio."""
        for error in (OSError, TimeoutError, ServidorSinRespuesta, ErrorActivacion, ValueError):
            procesar = Mock(side_effect=error())
            with self.subTest(error=error), patch("time.sleep") as dormir, self.assertRaises(error):
                reanudar(procesar)
            procesar.assert_called_once_with()
            dormir.assert_not_called()

    def test_plazo_antes_y_despues_de_la_pausa(self) -> None:
        """La pausa no amplía el margen de la pasada inicial."""
        for instantes in ([0, MARGEN_S], [0, 0, MARGEN_S]):
            procesar = Mock(side_effect=ActivacionNoDisponible())
            with (
                patch("time.sleep"),
                patch("time.monotonic", side_effect=instantes),
                self.assertRaises(ActivacionNoDisponible),
            ):
                reanudar(procesar)
            procesar.assert_called_once_with()
