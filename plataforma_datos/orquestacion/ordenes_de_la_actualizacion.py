"""Las órdenes fijas de la actualización: revalidar el catálogo antes de las fuentes y los pasos del paquete.

Cada orden lleva su tope: lo que puede tardar antes de que la actualización la corte y la dé por agotada. El de las
comprobaciones de los datos cubre la suma de los plazos de `npm run verificar:datos`. El de componer Cursos es el
plazo que le reserva el paquete (`medidas_del_ciclo.PLAZO_DE_COMPONER_S`), que cubre con margen sus medidas. Las
órdenes que no declaran un tope propio, incluidas las de las fuentes, usan `actualizar.TOPE_POR_ORDEN`.
"""

import math
import sys
import time
from collections.abc import Callable, Mapping, Sequence
from typing import NamedTuple

from plataforma_datos.comun.nucleo import DATOS_RELATIVOS
from plataforma_datos.orquestacion import hora_limite_del_motor
from plataforma_datos.orquestacion.medidas_del_ciclo import MARGEN, OTRAS_FASES_EN_EL_RUNNER_LENTO_S
from plataforma_datos.orquestacion.modulos import CARPETA_DEL_PAQUETE

PYTHON = sys.executable
TOPE_DE_LAS_COMPROBACIONES = 85 * 60
RESERVA_TRAS_COMPONER_S = OTRAS_FASES_EN_EL_RUNNER_LENTO_S * MARGEN
SIN_HORA_LIMITE_S = 24 * 60 * 60


class Orden(NamedTuple):
    """Una orden de la actualización: su rótulo, lo que se ejecuta y, si es una etapa de una fuente, cuáles.

    La conducta (pausa entre fuentes de red, reintento de una descarga) se decide por `fuente` y `etapa`, nunca por
    el rótulo, que es solo para personas. `tope` es lo que puede tardar, en segundos; sin él, el tope general.
    """

    nombre: str
    orden: Sequence[str]
    fuente: str | None = None
    etapa: str | None = None
    tope: int | None = None


COMPROBAR_LOS_DATOS = ("npm", "run", "verificar:datos")
COMPROBACIONES = (Orden("Comprobaciones de los datos nuevos", COMPROBAR_LOS_DATOS, tope=TOPE_DE_LAS_COMPROBACIONES),)

REVALIDAR_EL_CATALOGO = Orden(
    "Revalidar el catálogo de Cursos con el código vigente",
    (PYTHON, "-m", "plataforma_datos.cursos.revalidar_catalogo"),
)

EXPORTAR_EL_PAQUETE = Orden(
    "Exportar el paquete del motor", (PYTHON, "-m", "plataforma_datos.orquestacion.exportar_paquete")
)
COMPONER_EL_CATALOGO = Orden(
    "Componer el catálogo admitido de Cursos",
    (PYTHON, "-m", "plataforma_datos.cursos.componer_catalogo"),
)
ENSAMBLADO = (
    Orden("Incorporar datos globales admitidos", (PYTHON, "-m", "plataforma_datos.orquestacion.publicar_globales")),
    Orden("Preparar datos globales de la web", ("npm", "run", "globales:generar")),
    Orden("Preparar Biblioteca con sus enlaces admitidos", ("npm", "run", "lecturas:generar")),
    Orden("Preparar el informe de ejemplo", ("npm", "run", "informe:ejemplo")),
)
COTEJO_DE_ARTEFACTOS = Orden("Construir la web local y comprobar sus artefactos", ("npm", "run", "web:preparar"))
ORDENES_DEL_PAQUETE = (EXPORTAR_EL_PAQUETE, COMPONER_EL_CATALOGO, *ENSAMBLADO, COTEJO_DE_ARTEFACTOS, *COMPROBACIONES)
COMPLETAR_RENOMBRES = "FARO_COMPLETAR_RENOMBRES"
SI = "si"
EXPORTAR_EN_EL_CICLO_OPERATIVO = EXPORTAR_EL_PAQUETE._replace(
    orden=(*EXPORTAR_EL_PAQUETE.orden, "--completar-renombres")
)
RUTAS_DE_LA_ENTREGA = (
    CARPETA_DEL_PAQUETE,
    "web",
    f"{DATOS_RELATIVOS.as_posix()}/validados/catalogo-cursos",
)
_TOPES = {tuple(o.orden): o.tope for o in (REVALIDAR_EL_CATALOGO, *ORDENES_DEL_PAQUETE) if o.tope is not None}


def ordenes_del_paquete(entorno: Mapping[str, str]) -> tuple[Orden, ...]:
    """Las órdenes del paquete en este entorno.

    El ciclo operativo se reconoce por su señal propia, `COMPLETAR_RENOMBRES` con el valor `SI`, que solo fija el
    supervisor del ejecutor privado para su candidato; una ejecución en local no la tiene.

    Returns:
        `ORDENES_DEL_PAQUETE`, con la exportación que completa los renombres si es el ciclo operativo.
    """
    if entorno.get(COMPLETAR_RENOMBRES) != SI:
        return ORDENES_DEL_PAQUETE
    return (EXPORTAR_EN_EL_CICLO_OPERATIVO, *ORDENES_DEL_PAQUETE[1:])


def tope_de(
    orden: Sequence[str], general: int, entorno: Mapping[str, str] | None = None, ahora: Callable[[], float] = time.time
) -> int:
    """Dice cuánto puede tardar una orden antes de cortarla.

    Returns:
        Para componer, el tiempo que queda hasta la hora límite del motor menos la reserva de las fases siguientes
        (`tope_de_componer`); para las demás, el tope que declara la orden fija que coincide con ella o el general.
    """
    if tuple(orden) == tuple(COMPONER_EL_CATALOGO.orden):
        return tope_de_componer({} if entorno is None else entorno, ahora)
    return _TOPES.get(tuple(orden), general)


def tope_de_componer(entorno: Mapping[str, str], ahora: Callable[[], float] = time.time) -> int:
    """Todo el tiempo que queda hasta la hora límite del motor, menos la reserva de las fases que van detrás.

    Returns:
        Los segundos disponibles (al menos uno: si ya no queda tiempo, el motor no habría empezado el paquete) o, sin
        hora límite en el entorno, un día entero.
    """
    limite = hora_limite_del_motor.hora_limite(entorno)
    if limite is None:
        return SIN_HORA_LIMITE_S
    return max(1, math.floor(limite - ahora() - RESERVA_TRAS_COMPONER_S))
