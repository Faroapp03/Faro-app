"""Una promoción incierta solo admite una lectura de estado ligada a su orden original."""

import json
import subprocess
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from plataforma_datos.orquestacion.adaptador_versiones import AdaptadorVersiones
from plataforma_datos.orquestacion.contrato_activacion import ErrorActivacion
from plataforma_datos.orquestacion.modo_activacion import _marca, fijar_modo
from plataforma_datos.orquestacion.ordenes_ranuras import Ordenes
from plataforma_datos.orquestacion.pruebas.test_activacion_ranuras import (
    ANCLA,
    CANDIDATO,
    DEPLOYMENT,
    DEPLOYMENT_NUEVO,
    NUEVA,
)
from plataforma_datos.orquestacion.pruebas.test_almacen_trabajos import Memoria
from plataforma_datos.orquestacion.pruebas.test_ordenes_ranuras import REF
from plataforma_datos.orquestacion.verificacion_promocion import lectura_promocion

FASES = ("promoviendo-cursos", "promoviendo-intermedio", "promoviendo")
MARCA = "01" * 32
DUDOSA = {"version": 1, "error": "wrangler-incierto", "efecto": "incierto"}


class ComprobantePromocionTest(unittest.TestCase):
    """El estado de cada servicio debe probar su promoción y el identificador de despliegue."""

    def setUp(self) -> None:
        """Crea un almacén condicional y una configuración sintética sin claves."""
        self.almacen = Memoria()
        self.ordenes = Ordenes(self.almacen, REF, ANCLA["sha256Pareja"])
        config = SimpleNamespace(
            ejecucion=SimpleNamespace(solicitud_id=REF["solicitudId"]),
            configuracion_cloudflare=Path("principal.json"),
            configuracion_cloudflare_cursos=Path("cursos.json"),
        )
        self.base = AdaptadorVersiones(config, Path())
        self.base.artefacto = {**CANDIDATO, "ruta": "ejemplo"}
        self.invocar = Mock()
        self.base._invocar = self.invocar

    def test_una_marca_privada_de_operacion_sobrevive_al_reinicio(self) -> None:
        """La marca no se regenera al volver a leer. Los tres efectos son independientes."""
        anteriores = set()
        for fase in FASES:
            with self.subTest(fase=fase):
                with self.assertRaises(ErrorActivacion):
                    self.ordenes.marca(fase)
                marca = self.ordenes.consumir(fase)["marcaOrden"]
                self.assertRegex(marca, r"^[a-f0-9]{64}$")
                self.assertNotIn(marca, anteriores)
                anteriores.add(marca)
                segunda = Ordenes(self.almacen, REF, self.ordenes.pareja)
                self.assertEqual(segunda.marca(fase), marca)
                with self.assertRaises(ErrorActivacion):
                    segunda.consumir(fase)
                with self.assertRaises(ErrorActivacion):
                    Ordenes(self.almacen, REF, "0" * 64).marca(fase)
        self.assertEqual(self.ordenes.consumir("subiendo"), {})
        with self.assertRaises(ErrorActivacion):
            self.ordenes.marca("subiendo")

    def test_no_se_adopta_una_orden_del_protocolo_anterior(self) -> None:
        """Un permiso antiguo no se reinterpreta como una promoción con marca."""
        clave, cuerpo = _marca(REF, True, version=2)
        self.almacen.guardar_control(clave, cuerpo, None)
        anterior = SimpleNamespace(referencia=lambda: REF)
        with self.assertRaises(ErrorActivacion):
            fijar_modo(anterior, self.almacen, doble=True, modo="recuperar")
        clave, cuerpo = self.ordenes._control("promoviendo")
        self.almacen.guardar_control(clave, cuerpo, None)
        with self.assertRaises(ErrorActivacion):
            self.ordenes.marca("promoviendo")

    def test_lectura_aisla_marca_y_rechaza_operaciones_de_escritura(self) -> None:
        """El segundo servicio conserva su identidad exacta y no recibe una marca ajena."""
        for fase in FASES:
            marca = self.ordenes.consumir(fase)
            base = Mock()
            vista = lectura_promocion(base, self.ordenes, fase)
            origen, otro = ("cursos", "principal") if fase.endswith("cursos") else ("principal", "cursos")
            vista.operar("estado", servicio=origen)
            base.operar.assert_called_once_with("estado", servicio=origen, **marca)
            vista.operar("estado", servicio=otro)
            base.operar.assert_called_with("estado", servicio=otro)
            with self.assertRaises(ErrorActivacion):
                vista.operar("desplegar", servicio=origen)
            self.assertEqual(base.operar.call_count, 2)

    def _estado(self, servicio: str) -> dict:
        return {
            "version": 1,
            "artefacto": CANDIDATO,
            "servicio": servicio,
            "intencionId": REF["solicitudId"],
            "operacion": "estado",
            "resultado": {
                "deploymentId": DEPLOYMENT_NUEVO,
                "versiones": [{"versionId": NUEVA, "porcentaje": 100}],
            },
        }

    def _probar(self, error: dict, observado: dict, marca: str | None = MARCA) -> dict:
        self.invocar.reset_mock()
        self.invocar.side_effect = [
            subprocess.CompletedProcess([], 1, json.dumps(error)),
            subprocess.CompletedProcess([], 0, json.dumps(observado)),
        ]
        campos = {} if marca is None else {"marcaOrden": marca}
        with patch("shutil.which", return_value="node"):
            return self.base.operar(
                "desplegar",
                servicio=observado["servicio"],
                versionId=NUEVA,
                anteriorDeploymentId=DEPLOYMENT,
                **campos,
            )

    def test_una_respuesta_incierta_solo_admite_una_consulta(self) -> None:
        """El único efecto va seguido de estado con la misma marca en el mismo servicio."""
        for servicio in ("cursos", "principal"):
            estado = self._estado(servicio)
            self.assertEqual(self._probar(DUDOSA, estado), estado["resultado"])
            peticiones = [c.args[1] for c in self.invocar.call_args_list]
            self.assertEqual([p["operacion"] for p in peticiones], ["desplegar", "estado"])
            self.assertEqual([p["servicio"] for p in peticiones], [servicio] * 2)
            self.assertEqual([p["marcaOrden"] for p in peticiones], [MARCA] * 2)

    def test_no_se_reinterpreta_un_rechazo_ni_un_error_ajeno(self) -> None:
        """El protocolo antiguo o la respuesta no acreditada no permiten el rescate automático."""
        for error, marca in (
            (DUDOSA, None),
            ({**DUDOSA, "efecto": "rechazado"}, MARCA),
            ({**DUDOSA, "version": True}, MARCA),
            ({**DUDOSA, "efecto": "ninguno"}, MARCA),
            ({**DUDOSA, "extra": 0}, MARCA),
            ({**DUDOSA, "error": "acuse-invalido"}, MARCA),
        ):
            with self.subTest(error=error, marca=bool(marca)), self.assertRaises(ErrorActivacion):
                self._probar(error, self._estado("principal"), marca)
            self.assertEqual(self.invocar.call_count, 1)

    def test_rechaza_lectura_cambiada_y_porcentaje_incompleto(self) -> None:
        """La marca sola nunca acredita la versión servida."""
        for cambio in ("deployment", "version", "porcentaje"):
            estado = self._estado("principal")
            if cambio == "deployment":
                estado["resultado"]["deploymentId"] = DEPLOYMENT
            elif cambio == "version":
                estado["resultado"]["versiones"][0]["versionId"] = DEPLOYMENT
            else:
                estado["resultado"]["versiones"][0]["porcentaje"] = 99
            with self.subTest(cambio=cambio), self.assertRaises(ErrorActivacion):
                self._probar(DUDOSA, estado)
            self.assertEqual(self.invocar.call_count, 2)
