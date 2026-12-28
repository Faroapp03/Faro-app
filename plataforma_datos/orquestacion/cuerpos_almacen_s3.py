"""Cuerpos inmutables de Faro. El perfil acotado conserva un único miembro gzip por objeto.

Los nombres se derivan siempre del contenido original. Tanto la red como la expansión tienen
límites propios. Ningún byte se promueve a su ruta definitiva hasta verificar la huella original.
"""

import hashlib
import os
import stat
import zlib
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

from plataforma_datos.orquestacion.claves_almacen_s3 import _exigir
from plataforma_datos.orquestacion.cliente_s3 import SOCKET_S
from plataforma_datos.orquestacion.configuracion_almacen_s3 import ERROR_INVALIDO, AlmacenS3Invalido

TAM_BLOQUE = 64 * 1024
GZIP = zlib.MAX_WBITS + 16
NIVEL = 3


@dataclass(frozen=True)
class Cuerpo:
    """Expectativa local de un objeto, independiente de lo que declare la respuesta."""

    sha256: str | None
    limite: int
    compacto: bool

    @property
    def maximo_fisico(self) -> int:
        """Cota física con holgura para gzip, incluso si la entrada es incompresible.

        Returns:
            Máximo de bytes admitido en el transporte.
        """
        return self.limite + self.limite // 100 + 1024 if self.compacto else self.limite


def copiar_origen(origen: Path, salida: BinaryIO, objeto: Cuerpo, tiempo: Callable[[], float]) -> int:
    """Comprueba el origen de una subida y crea una copia independiente, desde el principio.

    Returns:
        Tamaño físico de la copia que se enviará.
    """
    _exigir(stat.S_ISREG(origen.lstat().st_mode))
    descriptor = os.open(origen, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC | os.O_NONBLOCK)
    with os.fdopen(descriptor, "rb") as archivo:
        datos = os.fstat(archivo.fileno())
        _exigir(stat.S_ISREG(datos.st_mode) and datos.st_nlink == 1 and datos.st_size == objeto.limite)
        huella = hashlib.sha256()
        compresor = zlib.compressobj(NIVEL, wbits=GZIP) if objeto.compacto else None
        total = 0
        while True:
            tiempo()
            bloque = archivo.read(TAM_BLOQUE)
            tiempo()
            if not bloque:
                break
            total += len(bloque)
            _exigir(total <= objeto.limite)
            huella.update(bloque)
            salida.write(compresor.compress(bloque) if compresor else bloque)
        _exigir(total == objeto.limite and huella.hexdigest() == objeto.sha256)
        if compresor:
            salida.write(compresor.flush())
        tiempo()
    fisico = salida.tell()
    _exigir(fisico <= objeto.maximo_fisico)
    salida.seek(0)
    return fisico


class _Receptor:
    def __init__(self, objeto: Cuerpo, salida: BinaryIO | None, tiempo: Callable[[], float]) -> None:
        self.objeto = objeto
        self.salida = salida
        self.tiempo = tiempo
        self.total = 0
        self.huella = hashlib.sha256()
        self.descompresor = zlib.decompressobj(GZIP) if objeto.compacto else None

    def _emitir(self, bloque: bytes) -> None:
        self.total += len(bloque)
        _exigir(self.total <= self.objeto.limite)
        self.huella.update(bloque)
        if self.salida is not None:
            self.salida.write(bloque)

    def recibir(self, bloque: bytes) -> None:
        """Interrumpe la expansión en el primer byte de más.

        Raises:
            AlmacenS3Invalido: Si la secuencia gzip está dañada.
        """
        if self.descompresor is None:
            self._emitir(bloque)
            return
        d = self.descompresor
        while bloque:
            self.tiempo()
            _exigir(not d.eof)
            try:
                salida = d.decompress(bloque, min(TAM_BLOQUE, self.objeto.limite - self.total + 1))
            except zlib.error:
                raise AlmacenS3Invalido(ERROR_INVALIDO) from None
            _exigir(not d.unused_data and (bool(salida) or len(d.unconsumed_tail) < len(bloque)))
            self._emitir(salida)
            bloque = d.unconsumed_tail

    def finalizar(self) -> int:
        """Cierra el flujo solo si están presentes la cola de gzip y la huella esperada.

        Returns:
            Tamaño íntegro original.
        """
        _exigir(self.descompresor is None or self.descompresor.eof)
        _exigir(self.objeto.sha256 is None or self.huella.hexdigest() == self.objeto.sha256)
        return self.total


def leer_respuesta(respuesta: dict, objeto: Cuerpo, salida: BinaryIO | None, tiempo: Callable[[], float]) -> int:
    """Consume y cierra la respuesta del SDK dentro de las cotas física y lógica.

    Returns:
        Tamaño original tras el último cotejo.
    """
    cuerpo = respuesta["Body"]
    try:
        longitud = respuesta.get("ContentLength")
        _exigir(type(longitud) is int and 0 <= longitud <= objeto.maximo_fisico)
        receptor = _Receptor(objeto, salida, tiempo)
        fisicos = 0
        while True:
            restante = tiempo()
            if fisicos < longitud:
                cuerpo.set_socket_timeout(min(SOCKET_S, restante))
            bloque = cuerpo.read(min(TAM_BLOQUE, longitud - fisicos + 1))
            tiempo()
            if not bloque:
                break
            fisicos += len(bloque)
            _exigir(fisicos <= longitud)
            receptor.recibir(bloque)
        _exigir(fisicos == longitud)
        return receptor.finalizar()
    finally:
        cuerpo.close()
