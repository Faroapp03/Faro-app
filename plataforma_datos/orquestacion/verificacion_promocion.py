"""Cotejo de la promoción propia al reanudar después de perder una respuesta del proveedor."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from plataforma_datos.orquestacion.adaptador_versiones import AdaptadorVersiones
from plataforma_datos.orquestacion.consumidor_activacion import Consumidor
from plataforma_datos.orquestacion.contrato_activacion import exigir
from plataforma_datos.orquestacion.ordenes_ranuras import Ordenes


@dataclass(frozen=True)
class LecturaPromocion:
    """Restringe la operación a estado y exige la marca al servicio que se está confirmando."""

    base: AdaptadorVersiones
    servicio_marcado: str
    marca: str

    def operar(self, operacion: str, *, servicio: str) -> dict[str, Any]:
        """El adaptador descarta una respuesta si el mensaje del despliegue no coincide.

        Returns:
            Estado del proveedor, sin exponer el mensaje en la respuesta.
        """
        exigir(operacion == "estado" and servicio in ("principal", "cursos"))
        campos = {"marcaOrden": self.marca} if servicio == self.servicio_marcado else {}
        return self.base.operar(operacion, servicio=servicio, **campos)


def lectura_promocion(
    base: AdaptadorVersiones, ordenes: Ordenes | None, fase: str
) -> LecturaPromocion | AdaptadorVersiones:
    """El protocolo anterior carece de marcas. Nunca se fabrica una durante una recuperación.

    Returns:
        Lector limitado a la fase de la promoción o el adaptador del protocolo anterior.
    """
    if ordenes is None:
        return base
    servicio = "cursos" if fase == "promoviendo-cursos" else "principal"
    return LecturaPromocion(base, servicio, ordenes.marca(fase))


def confirmar_promocion(
    confirmar: Callable[..., None],
    ordenes: Ordenes,
    consumidor: Consumidor,
    base: AdaptadorVersiones,
    **argumentos: object,
) -> None:
    """Aplica incluso al acuse privado los controles de identidad y propagación del cierre ordinario."""
    confirmar(consumidor, lectura_promocion(base, ordenes, "promoviendo"), **argumentos)
