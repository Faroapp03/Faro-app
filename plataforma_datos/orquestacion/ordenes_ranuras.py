"""Un permiso inmutable por efecto. Solo el ganador del PUT condicional puede enviar la orden.

El permiso se consume antes del proveedor. Un corte posterior puede dejar una intención sin resolver, pero
ni un 404 atrasado ni una segunda ejecución pueden convertir un permiso ya consumido en otra emisión.
"""

import json
import secrets
from dataclasses import dataclass
from typing import Any

from plataforma_datos.orquestacion.almacen_trabajos import MAX_CONTROL_BYTES, AlmacenTrabajos
from plataforma_datos.orquestacion.contrato_activacion import HEX64, exigir, json_estricto, texto

FASES = frozenset(
    inicio + sufijo for inicio in ("subiendo", "promoviendo") for sufijo in ("-cursos", "-intermedio", "")
)


@dataclass(frozen=True)
class Ordenes:
    """Vincula las seis órdenes a la reserva y a la pareja de artefactos comprobadas."""

    almacen: AlmacenTrabajos
    referencia: dict[str, Any]
    pareja: str

    def _control(self, fase: str, marca: str = "") -> tuple[str, bytes]:
        exigir(fase in FASES)
        texto(self.pareja, HEX64)
        ref = self.referencia
        ruta = f"{ref['solicitudId']}/{ref['revisionReserva']}/{ref['runId']}.json"
        documento = {"version": 1, **ref, "fase": fase, "sha256Pareja": self.pareja}
        if marca:
            exigir(fase.startswith("promoviendo"))
            texto(marca, HEX64)
            documento.update(version=2, marcaOrden=marca)
        return f"ordenes-activacion/v1/{fase}/{ruta}", json.dumps(documento, sort_keys=True).encode()

    def _leer(self, fase: str) -> str | None:
        clave, esperado = self._control(fase)
        lectura = self.almacen.leer_control(clave, MAX_CONTROL_BYTES)
        if lectura is None:
            return None
        marca = ""
        if fase.startswith("promoviendo"):
            marca = json_estricto(lectura[0]).get("marcaOrden")
            texto(marca, HEX64)
            _, esperado = self._control(fase, marca)
        exigir(lectura[0] == esperado)
        return marca

    def consumida(self, fase: str) -> bool:
        """Solo la escritura condicional permite emitir una orden nueva.

        Returns:
            Si el almacén acredita que ya se consumió el permiso.
        """
        return self._leer(fase) is not None

    def marca(self, fase: str) -> str:
        """Obtiene la marca opaca de una promoción ya autorizada.

        Returns:
            Marca de una sola orden, vinculada a la fase, reserva, ejecución y pareja.
        """
        exigir(fase.startswith("promoviendo"))
        valor = self._leer(fase)
        texto(valor, HEX64)
        return valor

    def consumir(self, fase: str) -> dict[str, str]:
        """Vincula la marca antes de emitir. Una colisión o un acuse incierto nunca dan permiso.

        Returns:
            Argumentos adicionales del proveedor. Las subidas ya tienen identidad de inventario.
        """
        marca = secrets.token_hex(32) if fase.startswith("promoviendo") else ""
        clave, contenido = self._control(fase, marca)
        exigir(self.almacen.guardar_control(clave, contenido, None) is True)
        exigir(self._leer(fase) == marca)
        return {"marcaOrden": marca} if marca else {}
