"""Clasifica la terminación del motor antes de leer el recibo.

El motor escribe el recibo completo o no genera ningún archivo (`candidato._crear_recibo`). El supervisor distingue
la interrupción por señal y la terminación sin recibo de los fallos de lectura o escritura (`entrada-salida`).
El vencimiento del plazo se identifica mediante la excepción `TimeoutExpired` encadenada en `diario_mantenimiento`.
"""

CAUSA_SENAL = "motor-terminado-por-senal"
CAUSA_SIN_RECIBO = "motor-sin-recibo"
CAUSAS = (CAUSA_SENAL, CAUSA_SIN_RECIBO)


class MotorSinRecibo(ValueError):
    """El motor terminó sin un recibo que leer; lleva la causa cerrada con que lo anota el diario."""

    def __init__(self, mensaje: str, causa: str) -> None:
        """Guarda el mensaje genérico del supervisor y la causa cerrada."""
        super().__init__(mensaje)
        self.causa = causa


def exigir_recibo(codigo: int, hay_recibo: bool, mensaje: str) -> None:
    """Comprueba cómo terminó el motor antes de leer su recibo.

    Raises:
        MotorSinRecibo: Si una señal interrumpe el motor o este termina sin recibo.
    """
    if codigo < 0:
        raise MotorSinRecibo(mensaje, CAUSA_SENAL)
    if not hay_recibo:
        raise MotorSinRecibo(mensaje, CAUSA_SIN_RECIBO)
