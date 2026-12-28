"""El selector final solo se mueve tras acreditar la reserva y una intención durable."""

import copy
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from plataforma_datos.orquestacion.activacion_selector_ranuras import publicar_selector_final
from plataforma_datos.orquestacion.contrato_activacion import ErrorActivacion, EstadoDespliegueAtrasado, exigir
from plataforma_datos.orquestacion.pruebas.test_activacion_ranuras import (
    ANCLA,
    CURSOS,
    DEPLOYMENT_NUEVO,
    NUEVA,
    REFERENCIA,
)

FINAL = "00000000-0000-0000-0000-000000000005"


class ConsumidorLocal:
    """Doble de las fases nativas de activación."""

    def __init__(self) -> None:
        self.actual = {
            "fase": "cursos-confirmado",
            "versionIdCursos": CURSOS["versionId"],
            "deploymentIdCursos": CURSOS["deploymentId"],
            "versionId": None,
        }
        self.perder: str | None = None

    def referencia(self) -> dict:
        """Identifica el trabajo sin modificar su reserva.

        Returns:
            Referencia sintética.
        """
        return REFERENCIA

    def transicion(self, _operacion: str, paso: dict) -> str:
        """Aplica una fase y puede perder el acuse después.

        Returns:
            Acuse aplicado.

        Raises:
            OSError: Si se pierde el acuse durable.
        """
        self.actual["fase"] = paso["tipo"]
        if "versionId" in paso:
            self.actual["versionId"] = paso["versionId"]
        if self.perder == paso["tipo"]:
            self.perder = None
            raise OSError("acuse perdido")
        return "aplicado"


class AdaptadorLocal:
    """Simula las dos operaciones del proveedor y su lectura posterior."""

    def __init__(self) -> None:
        self.base = self
        self.versiones: list[str] = []
        self.activo = NUEVA
        self.efectos: list[str] = []
        self.perder: str | None = None

    def subir_final(self) -> str:
        """Registra el UUID final antes del acuse.

        Returns:
            UUID subido.

        Raises:
            OSError: Si el acuse se pierde.
        """
        self.efectos.append("subir-final")
        self.versiones.append(FINAL)
        if self.perder == "subir":
            self.perder = None
            raise OSError("acuse perdido")
        return FINAL

    def buscar_final(self) -> list[str]:
        """Lee las versiones de la identidad final.

        Returns:
            UUID coincidentes.
        """
        return list(self.versiones)

    def promover_intermedio(self, version: str, deployment: str) -> None:
        """Promueve el UUID final bajo la condición del deployment intermedio.

        Raises:
            OSError: Si el acuse se pierde.
        """
        exigir(version == FINAL and deployment == DEPLOYMENT_NUEVO and self.activo == NUEVA)
        self.efectos.append("promover-final")
        self.activo = FINAL
        if self.perder == "promover":
            self.perder = None
            raise OSError("acuse perdido")


def confirmar(consumidor: ConsumidorLocal, proveedor: AdaptadorLocal) -> None:
    """Confirma solo por la lectura de la versión efectivamente servida."""
    exigir(proveedor.activo == FINAL and consumidor.actual["versionId"] == FINAL)
    consumidor.actual["fase"] = "confirmada"


class ActivacionSelectorTest(unittest.TestCase):
    """La sonda y los efectos del proveedor usan dobles locales."""

    def cliente(self) -> SimpleNamespace:
        """Prepara una lectura de progreso ya confirmado.

        Returns:
            Cliente de lectura sintético.
        """
        progreso = {
            "fase": "principal-intermedio-confirmado",
            "versionIntermedia": NUEVA,
            "deploymentIntermedio": DEPLOYMENT_NUEVO,
        }
        return SimpleNamespace(leer=lambda _r: {"ancla": ANCLA, "progreso": progreso})

    def test_confirma_el_acuse_privado_sin_repetir_el_despliegue(self) -> None:
        """Una lectura fresca de la misma reserva confirma el acuse una sola vez."""

        class ConsumidorConEstado(ConsumidorLocal):
            @property
            def actual(self) -> dict:
                return self.estado["ultimaActivacion"]

            @actual.setter
            def actual(self, valor: dict) -> None:
                self.estado = {"revision": 9, "ultimaActivacion": valor}

        consumidor, proveedor = ConsumidorConEstado(), AdaptadorLocal()
        consumidor.configuracion = object()
        consumidor.cliente = object()
        conservadas = []
        confirmaciones = []

        def promover(version: str, anterior: str) -> None:
            self.assertEqual((version, anterior), (FINAL, DEPLOYMENT_NUEVO))
            proveedor.efectos.append("promover-final")
            proveedor.activo = FINAL
            raise EstadoDespliegueAtrasado(FINAL, CURSOS["deploymentId"], DEPLOYMENT_NUEVO)

        def fresco(_configuracion: object, _cliente: object) -> ConsumidorConEstado:
            nuevo = ConsumidorConEstado()
            nuevo.estado = copy.deepcopy(consumidor.estado)
            return nuevo

        def confirmar_acuse(actual: ConsumidorConEstado, _base: object, *, acuse: dict) -> None:
            self.assertEqual(acuse, {"versionId": FINAL, "deploymentId": CURSOS["deploymentId"]})
            confirmaciones.append(acuse)
            actual.actual["fase"] = "confirmada"

        proveedor.promover_intermedio = promover
        with (
            patch("plataforma_datos.orquestacion.activacion_selector_ranuras.Consumidor", side_effect=fresco),
            patch(
                "plataforma_datos.orquestacion.activacion_selector_ranuras.preparar_intermedia",
                return_value={"versionId": NUEVA},
            ),
        ):
            publicar_selector_final(consumidor, self.cliente(), proveedor, ANCLA, (confirmar_acuse, conservadas.append))
        self.assertEqual(proveedor.efectos, ["subir-final", "promover-final"])
        self.assertEqual(len(confirmaciones), 1)
        self.assertEqual(len(conservadas), 2)
        self.assertEqual(consumidor.actual["fase"], "confirmada")

    def test_el_acuse_no_autoriza_un_estado_o_pareja_modificados(self) -> None:
        """Una revisión cambiada o una pareja ajena detiene la confirmación."""

        class ConsumidorConEstado(ConsumidorLocal):
            @property
            def actual(self) -> dict:
                return self.estado["ultimaActivacion"]

            @actual.setter
            def actual(self, valor: dict) -> None:
                self.estado = {"revision": 9, "ultimaActivacion": valor}

        for caso in ("revision", "fase", "pareja", "version", "despliegue"):
            with self.subTest(caso=caso):
                consumidor = ConsumidorConEstado()
                consumidor.actual.update({"fase": "subida", "versionId": FINAL})
                consumidor.configuracion = object()
                consumidor.cliente = object()
                proveedor = AdaptadorLocal()
                fallo = EstadoDespliegueAtrasado(
                    NUEVA if caso == "version" else FINAL,
                    CURSOS["deploymentId"],
                    FINAL if caso == "despliegue" else DEPLOYMENT_NUEVO,
                )
                proveedor.promover_intermedio = Mock(side_effect=fallo)
                confirmar_acuse = Mock()
                cliente = self.cliente()
                leer = cliente.leer
                lecturas = []

                def fresco(_configuracion: object, _cliente: object) -> ConsumidorConEstado:
                    nuevo = ConsumidorConEstado()
                    nuevo.estado = copy.deepcopy(consumidor.estado)  # noqa: B023 - Dentro de la iteración.
                    if caso == "revision":  # noqa: B023 - Dentro de la iteración.
                        nuevo.estado["revision"] += 1
                    if caso == "fase":  # noqa: B023 - Dentro de la iteración.
                        nuevo.actual["fase"] = "confirmada"
                    return nuevo

                def lectura(referencia: dict) -> dict:
                    estado = leer(referencia)  # noqa: B023 - Dentro de la iteración.
                    lecturas.append(1)  # noqa: B023 - Dentro de la iteración.
                    if caso == "pareja" and len(lecturas) > 1:  # noqa: B023 - Dentro de la iteración.
                        estado["ancla"] = {}
                    return estado

                cliente.leer = lectura
                with (
                    patch("plataforma_datos.orquestacion.activacion_selector_ranuras.Consumidor", side_effect=fresco),
                    patch(
                        "plataforma_datos.orquestacion.activacion_selector_ranuras.preparar_intermedia",
                        return_value={"versionId": NUEVA},
                    ),
                    self.assertRaises(ErrorActivacion),
                ):
                    publicar_selector_final(consumidor, cliente, proveedor, ANCLA, (confirmar_acuse, lambda _p: None))
                proveedor.promover_intermedio.assert_called_once()
                confirmar_acuse.assert_not_called()

    def test_cortes_despues_del_efecto_se_reconcilian_sin_repetir(self) -> None:
        """La subida y el despliegue inciertos no se repiten al recuperar."""
        for corte in (None, "subir", "promover"):
            with self.subTest(corte=corte):
                consumidor, proveedor = ConsumidorLocal(), AdaptadorLocal()
                proveedor.perder = corte
                with patch(
                    "plataforma_datos.orquestacion.activacion_selector_ranuras.preparar_intermedia",
                    return_value={"versionId": NUEVA},
                ) as sonda:
                    if corte:
                        with self.assertRaises(OSError):
                            publicar_selector_final(
                                consumidor, self.cliente(), proveedor, ANCLA, (confirmar, lambda _p: None)
                            )
                    publicar_selector_final(consumidor, self.cliente(), proveedor, ANCLA, (confirmar, lambda _p: None))
                self.assertEqual(proveedor.efectos, ["subir-final", "promover-final"])
                self.assertEqual(consumidor.actual["fase"], "confirmada")
                self.assertGreaterEqual(sonda.call_count, 1)

    def test_intencion_perdida_sin_subida_no_da_otro_permiso(self) -> None:
        """Si no se observa la subida, la recuperación se detiene sin repetirla."""
        consumidor, proveedor = ConsumidorLocal(), AdaptadorLocal()
        consumidor.perder = "subiendo"
        with patch(
            "plataforma_datos.orquestacion.activacion_selector_ranuras.preparar_intermedia",
            return_value={"versionId": NUEVA},
        ):
            with self.assertRaises(OSError):
                publicar_selector_final(consumidor, self.cliente(), proveedor, ANCLA, (confirmar, lambda _p: None))
            with self.assertRaises(ErrorActivacion):
                publicar_selector_final(consumidor, self.cliente(), proveedor, ANCLA, (confirmar, lambda _p: None))
        self.assertEqual(proveedor.efectos, [])

    def test_sonda_rechazada_no_lanza_ningun_efecto_final(self) -> None:
        """Un fallo de prueba de reserva bloquea la subida de la versión final."""
        consumidor, proveedor = ConsumidorLocal(), AdaptadorLocal()
        with (
            patch(
                "plataforma_datos.orquestacion.activacion_selector_ranuras.preparar_intermedia",
                side_effect=ErrorActivacion("sonda rechazada"),
            ),
            self.assertRaises(ErrorActivacion),
        ):
            publicar_selector_final(consumidor, self.cliente(), proveedor, ANCLA, (confirmar, lambda _p: None))
        self.assertEqual(proveedor.efectos, [])
        self.assertEqual(consumidor.actual["fase"], "cursos-confirmado")
