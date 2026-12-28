"""Relevo del segundo intento antes y después de consumir el permiso de cada uno de los seis efectos."""

import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from plataforma_datos.orquestacion.adaptador_ranuras import AdaptadorRanuras
from plataforma_datos.orquestacion.comprobante_ranuras import conservar_retorno
from plataforma_datos.orquestacion.contrato_activacion import ErrorActivacion, EstadoDespliegueAtrasado
from plataforma_datos.orquestacion.errores_mantenimiento import ActivacionNoDisponible, ServidorSinRespuesta
from plataforma_datos.orquestacion.ordenes_ranuras import FASES, Ordenes
from plataforma_datos.orquestacion.pruebas.test_activacion_ranuras import (
    ANCLA,
    CURSOS,
    DEPLOYMENT_NUEVO,
    NUEVA,
    REFERENCIA,
)
from plataforma_datos.orquestacion.pruebas.test_almacen_trabajos import Memoria
from plataforma_datos.orquestacion.reanudar_orden import emitir_pendiente
from plataforma_datos.orquestacion.relectura_activacion import reanudar

REF = {**REFERENCIA, "runId": "123"}
FINAL = "00000000-0000-0000-0000-000000000005"
MODULO = "plataforma_datos.orquestacion."


class RelevoTest(unittest.TestCase):
    """Prueba el adaptador y la emisión condicional con un proveedor, autoridad y R2 simulados."""

    def preparar(self, fase: str) -> None:
        """Representa una intención ya aplicada por la autoridad del primer intento."""
        intermedio = fase.endswith("-intermedio")
        actual = {
            "fase": "cursos-confirmado" if intermedio else fase,
            "evidencia": {"anterior": {"cursos": ANCLA["cursos"], "principal": ANCLA["principal"]}},
            "versionIdCursos": CURSOS["versionId"],
            "deploymentIdCursos": CURSOS["deploymentId"],
            "versionId": FINAL,
            "recuperacion": {"intento": "2"},
        }
        progreso = {
            "fase": fase
            if intermedio
            else "reservada"
            if fase.endswith("-cursos")
            else "principal-intermedio-confirmado",
            "versionIntermedia": NUEVA,
            "deploymentIntermedio": DEPLOYMENT_NUEVO,
            "revision": 3,
        }
        configuracion = SimpleNamespace(ejecucion=SimpleNamespace(recuperacion_activacion=True, run_attempt="2"))
        self.consumidor = Mock(configuracion=configuracion, actual=actual, estado={"revision": 8})
        self.consumidor.referencia.return_value = REF
        self.cliente = Mock()
        self.cliente.leer.return_value = {"ancla": ANCLA, "progreso": progreso}
        self.adaptador = AdaptadorRanuras(Mock(), Path(), ANCLA, {}, (Mock(), "9" * 64))
        self.adaptador.ordenes = Ordenes(Memoria(), REF, ANCLA["sha256Pareja"])
        self.adaptador.comprobar_anterior = Mock()
        self.adaptador.observar_intermedio = Mock(return_value=DEPLOYMENT_NUEVO)
        self.adaptador._subir = Mock(return_value=FINAL)
        self.adaptador.buscar_cursos = Mock(return_value=[NUEVA] if fase == "promoviendo-cursos" else [])
        self.adaptador.buscar_intermedio = Mock(return_value=[NUEVA] if fase == "promoviendo-intermedio" else [])
        self.adaptador.buscar_final = Mock(return_value=[FINAL] if fase == "promoviendo" else [])
        self.confirmar = Mock()
        if fase in ("subiendo", "promoviendo"):
            conservar_retorno(self.consumidor, self.cliente, self.adaptador.ordenes.almacen, ANCLA, progreso)
        if fase not in ("cursos-confirmado", "subiendo", "subida"):
            self.cliente.comprobar_reserva.side_effect = AssertionError("El servidor no autoriza esta fase")

    def continuar(self) -> None:
        """Usa una lectura fresca de la misma autoridad."""
        with patch(MODULO + "reanudar_orden.Consumidor", return_value=self.consumidor):
            emitir_pendiente(self.consumidor, self.cliente, self.adaptador, self.confirmar)

    def test_solo_una_emision_por_fase(self) -> None:
        """Tras perder el acuse de intención se emite una vez incluso releyendo una intención atrasada."""
        for fase in FASES:
            with self.subTest(fase=fase):
                self.preparar(fase)
                self.continuar()
                self.continuar()
                self.assertTrue(self.adaptador.ordenes.consumida(fase))
                self.assertEqual(self.adaptador._subir.call_count, int(fase.startswith("subiendo")))
                self.assertEqual(self.adaptador.base.operar.call_count, int(fase.startswith("promoviendo")))

    def test_el_retorno_tiene_que_coincidir_antes_de_promover(self) -> None:
        """El servidor no admite la sonda al promover. Se exige en cambio el deployment conservado."""
        self.preparar("promoviendo")
        self.cliente.leer.return_value["progreso"]["deploymentIntermedio"] = FINAL
        self.adaptador.observar_intermedio.return_value = FINAL
        with self.assertRaises(ErrorActivacion):
            self.continuar()
        self.cliente.comprobar_reserva.assert_not_called()
        self.adaptador.base.operar.assert_not_called()

    def test_orden_incierta_no_se_repite(self) -> None:
        """El corte de red tras consumir el permiso no concede emitir otra vez."""
        for fase in FASES:
            with self.subTest(fase=fase):
                self.preparar(fase)
                self.adaptador._subir.side_effect = OSError()
                self.adaptador.base.operar.side_effect = OSError()
                with self.assertRaises(OSError):
                    self.continuar()
                self.continuar()
                self.assertEqual(self.adaptador._subir.call_count + self.adaptador.base.operar.call_count, 1)

    def test_relevo_ajeno_duplicado_y_ancla_distinta(self) -> None:
        """No basta que un permiso no exista para poder crearlo."""
        for caso in ("relevo", "duplicado", "ancla", "cierre", "sonda"):
            with self.subTest(caso=caso):
                self.preparar("promoviendo")
                if caso == "relevo":
                    self.consumidor.actual["recuperacion"]["intento"] = "3"
                elif caso == "duplicado":
                    self.adaptador.buscar_final.return_value = [FINAL, FINAL]
                elif caso == "ancla":
                    self.cliente.leer.return_value["ancla"] = {}
                elif caso == "cierre":
                    self.consumidor.actual["cierre"] = {}
                else:
                    self.adaptador.observar_intermedio.return_value = FINAL
                with self.assertRaises(ErrorActivacion):
                    self.continuar()
                self.adaptador.base.operar.assert_not_called()
                self.assertFalse(self.adaptador.ordenes.consumida("promoviendo"))

    def test_no_se_pierde_el_acuse_por_reiniciar(self) -> None:
        """Un HTTP temporal durante el cotejo del acuse no permite perder el vínculo a su deployment."""
        self.preparar("promoviendo")
        self.adaptador.base.operar.side_effect = EstadoDespliegueAtrasado(FINAL, NUEVA, DEPLOYMENT_NUEVO)
        with (
            patch(MODULO + "activacion_selector_ranuras.Consumidor", side_effect=ActivacionNoDisponible()),
            patch("time.sleep") as dormir,
            self.assertRaises(ServidorSinRespuesta),
        ):
            reanudar(self.continuar)
        dormir.assert_not_called()
        self.adaptador.base.operar.assert_called_once()
        self.confirmar.assert_not_called()
