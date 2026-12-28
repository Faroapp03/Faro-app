"""Duración de las etapas del ciclo y reserva de tiempo para la publicación.

La duración de las fuentes abarca desde el inicio del motor hasta el final de la última etapa de fuente del diario.
Incluye las esperas de red y las pausas por dominio. El plazo de composición de Cursos es `PLAZO_DE_COMPONER_S`.
Para cada fase local del paquete, `medir_paquete` aporta la duración de referencia y el factor por tipo de trabajo
la ajusta al rendimiento del ejecutor de GitHub. Las mediciones superiores requieren actualizar las referencias.

`RESERVA_DEL_PAQUETE_S` determina el plazo del motor (`ejecutor_operativo.PLAZO_CANDIDATO_S`) y la reserva hasta
la hora límite (`hora_limite_del_motor.NECESARIO_S`). El plazo de la tarea de GitHub cubre también la preparación
y el cierre del supervisor.
"""

FUENTES_S = 6_898
ANTES_DEL_MOTOR_S = 634
MARGEN_POR_CIENTO = 20
MARGEN = 1 + MARGEN_POR_CIENTO / 100

COMPONER_EN_EL_MAC_S = 23.95 * 60
COMPONER_EN_EL_RUNNER_S = 3_404.630
PLAZO_DE_COMPONER_S = 90 * 60

PRUEBAS_PYTHON_EN_EL_MAC_S = 1_129.301
PRUEBAS_NODE_EN_EL_MAC_S = 162
RESTO_EN_EL_MAC_S = 20.299
PAQUETE_EN_EL_MAC_S = COMPONER_EN_EL_MAC_S + PRUEBAS_PYTHON_EN_EL_MAC_S + PRUEBAS_NODE_EN_EL_MAC_S + RESTO_EN_EL_MAC_S

PYTHON_EN_EL_RUNNER_NORMAL = 1_089.989 / 826.468
NODE_EN_EL_RUNNER_LENTO = 892.481 / 259.799
VARIACION_DEL_RUNNER = 1.54
PYTHON_EN_EL_RUNNER_LENTO = PYTHON_EN_EL_RUNNER_NORMAL * VARIACION_DEL_RUNNER

NODE_Y_RESTO_DEL_PAQUETE_EN_EL_MAC_S = PRUEBAS_NODE_EN_EL_MAC_S + RESTO_EN_EL_MAC_S
OTRAS_FASES_EN_EL_RUNNER_LENTO_S = (
    PRUEBAS_PYTHON_EN_EL_MAC_S * PYTHON_EN_EL_RUNNER_LENTO
    + NODE_Y_RESTO_DEL_PAQUETE_EN_EL_MAC_S * NODE_EN_EL_RUNNER_LENTO
)

RESERVA_DEL_PAQUETE_S = PLAZO_DE_COMPONER_S + OTRAS_FASES_EN_EL_RUNNER_LENTO_S * MARGEN
