"""Selección de copias que deben poder restaurarse antes de liberar espacio.

La reserva avanza al terminar el motor. La versión pública puede ir por detrás. Para mover el
historial se coteja la huella exacta del manifiesto servido con la de una entrega acreditada.
"""

import json
from collections.abc import Callable
from dataclasses import dataclass

from plataforma_datos.orquestacion import almacen_trabajos as trabajos
from plataforma_datos.orquestacion.contrato_de_trabajos import exigir, hexa, objeto
from plataforma_datos.orquestacion.presupuesto_almacen import MAX_PUBLICACIONES

PUESTOS = ("anterior", "vigente", "ultimaValidada", "referencia")


def codificar(datos: dict) -> bytes:
    """Valida las tuplas y el orden de las reservas.

    Returns:
        Control de publicaciones sin credenciales, fechas inferidas ni rutas de archivo.
    """
    objeto(datos, "version,vigente,anterior,ultimaValidada,referencia")
    exigir(type(datos["version"]) is int and datos["version"] == 1)
    filas = [trabajos._tupla(datos[k]) for k in PUESTOS]
    for a, b in zip(filas[:-1], filas[1:], strict=True):
        exigir(a["revisionReserva"] < b["revisionReserva"] or a == b)
    exigir(filas[0] != filas[1])
    contenido = json.dumps(datos, sort_keys=True, separators=(",", ":")).encode("ascii")
    exigir(len(contenido) <= MAX_PUBLICACIONES)
    return contenido


def decodificar(contenido: bytes) -> dict:
    """Lee un control exacto. Los duplicados y los campos desconocidos interrumpen la operación.

    Returns:
        Tuplas de las dos entregas, la última validada y el último trabajo cotejado.
    """
    datos = trabajos._json(contenido, MAX_PUBLICACIONES)
    exigir(codificar(datos) == contenido)
    return datos


@dataclass(frozen=True)
class Trabajo:
    """Descriptor comprobado con su recibo y la identidad pública de su artefacto, si existe."""

    descriptor: dict
    manifiesto: str | None

    def referencia(self) -> dict:
        """Calcula el mismo estado que tendría la cabecera tras confirmar este trabajo.

        Returns:
            Cabecera esperada para la reserva y su resultado.
        """
        exigir((self.descriptor.get("artefacto") is not None) == (self.manifiesto is not None))
        estado = "validado" if self.manifiesto is not None else "rechazado"
        return trabajos._nueva_referencia(self.descriptor, {"resultado": estado})


def leer(identidad: dict, almacen: trabajos.AlmacenTrabajos) -> Trabajo:
    """Acredita el trabajo con los lectores de recibos, manifiestos y distribuciones de la aplicación.

    Returns:
        Trabajo con la huella de los bytes que deberían verse en el origen público.
    """
    t = trabajos._tupla(identidad)
    lectura = trabajos.recuperar_trabajo(t["solicitudId"], t["revisionReserva"], t["runId"], almacen)
    exigir(lectura is not None)
    descriptor = lectura[0]
    exigir(descriptor["version"] >= trabajos.VERSION_INDICE)
    artefacto = descriptor["artefacto"]
    if artefacto is None:
        return Trabajo(descriptor, None)
    doc = trabajos.leer_descriptor_artefacto(
        artefacto["revisionCodigo"], artefacto["huellaPaquete"], artefacto["sha256Artefacto"], almacen
    )
    huellas = [f["sha256"] for f in doc["archivos"] if f["ruta"] == "web/firmas/manifiesto.json"]
    exigir(len(huellas) == 1 and huellas[0] == doc["sha256ManifiestoDispositivo"])
    hexa(huellas[0], trabajos.SHA256)
    return Trabajo(descriptor, huellas[0])


def _continuidad(actual: Trabajo, previo: Trabajo, ref: dict) -> None:
    exigir(ref == actual.referencia())
    antes = previo.referencia()
    if antes["trabajo"] != ref["trabajo"]:
        exigir(antes["revisionReserva"] < ref["revisionReserva"])
        exigir(actual.descriptor["base"] == antes["baseOperativa"])
        exigir(actual.descriptor["ultimaValidadaAnterior"] == antes["ultimaValidada"])


def relevar(datos: dict, ref: dict, publica: str, consultar: Callable[[dict], Trabajo]) -> dict:
    """Comprueba la cadena operativa y la web antes de desplazar la entrega anterior.

    Returns:
        Asientos del nuevo corte, pendientes de restauración y confirmación condicional.
    """
    codificar(datos)
    trabajos._referencia(ref)
    hexa(publica, trabajos.SHA256)
    exigir(ref["trabajo"] is not None and not ref["bloqueoOperativo"])
    actual = consultar(ref["trabajo"])
    previo = consultar(datos["referencia"])
    _continuidad(actual, previo, ref)
    valida = consultar(datos["ultimaValidada"])
    exigir(valida.manifiesto is not None and valida.descriptor["generacion"] == previo.referencia()["ultimaValidada"])
    exigir(consultar(datos["anterior"]).manifiesto is not None)
    vigente = consultar(datos["vigente"])
    exigir(vigente.manifiesto is not None)
    nuevo = {**datos, "referencia": ref["trabajo"]}
    if actual.manifiesto is not None:
        nuevo["ultimaValidada"] = ref["trabajo"]
    if publica != vigente.manifiesto:
        exigir(publica in (valida.manifiesto, actual.manifiesto))
        nuevo["anterior"] = datos["vigente"]
        nuevo["vigente"] = ref["trabajo"] if publica == actual.manifiesto else datos["ultimaValidada"]
    codificar(nuevo)
    return nuevo
