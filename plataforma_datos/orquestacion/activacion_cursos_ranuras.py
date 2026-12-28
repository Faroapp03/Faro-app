"""Publica Cursos doble con las fases nativas y reconcilia únicamente por inventario."""

from typing import Any

from plataforma_datos.orquestacion.activacion import _confirmar_cursos, _publicar
from plataforma_datos.orquestacion.adaptador_ranuras import AdaptadorRanuras
from plataforma_datos.orquestacion.consumidor_activacion import Consumidor
from plataforma_datos.orquestacion.contrato_activacion import exigir
from plataforma_datos.orquestacion.lectura_activacion import CURSOS
from plataforma_datos.orquestacion.verificacion_promocion import lectura_promocion


class _CursosDoble:
    def __init__(self, adaptador: AdaptadorRanuras, consumidor: Consumidor) -> None:
        self.adaptador = adaptador
        self.consumidor = consumidor

    def operar(self, operacion: str, *, servicio: str, **campos: object) -> dict[str, Any]:
        if operacion == "subir":
            exigir(servicio == "cursos" and not campos)
            return {"versionId": self.adaptador.subir_cursos()}
        if operacion == "desplegar":
            exigir(servicio == "cursos")
            campos.update(self.adaptador.consumir_orden(CURSOS.promoviendo))
        if operacion == "estado" and servicio == "cursos" and self.consumidor.actual["fase"] == CURSOS.promoviendo:
            lectura = lectura_promocion(self.adaptador.base, self.adaptador.ordenes, CURSOS.promoviendo)
            return lectura.operar("estado", servicio=servicio)
        return self.adaptador.base.operar(operacion, servicio=servicio, **campos)


def publicar_cursos_doble(consumidor: Consumidor, adaptador: AdaptadorRanuras, ancla: dict[str, Any]) -> None:
    """Reutiliza la máquina nativa; un resultado incierto se concilia sin repetir el efecto."""
    fase = consumidor.actual["fase"]
    if fase in ("preparada", "subiendo-cursos", CURSOS.subida):
        adaptador.comprobar_anterior(ancla, ancla["cursos"])
    if fase == "subiendo-cursos":
        versiones = adaptador.buscar_cursos()
        exigir(len(versiones) == 1)
        consumidor.transicion("paso", {"tipo": CURSOS.subida, CURSOS.version: versiones[0]})
    elif fase == "promoviendo-cursos":
        _confirmar_cursos(consumidor, _CursosDoble(adaptador, consumidor))
    if consumidor.actual["fase"] in ("preparada", CURSOS.subida):
        _publicar(consumidor, _CursosDoble(adaptador, consumidor), CURSOS, "preparada")
