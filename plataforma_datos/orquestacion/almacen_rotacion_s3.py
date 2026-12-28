"""Listado íntegro y retirada individual de objetos registrados en una única instalación.

Este cliente solo se crea para la rotación dentro del ejecutor en exclusiva. El adaptador de
lectura y escritura del producto sigue rechazando las operaciones de listado y retirada.
"""

import io
import re
from datetime import UTC, datetime
from http import HTTPStatus
from urllib.parse import parse_qsl, urlsplit

from botocore.awsrequest import AWSPreparedRequest, AWSResponse
from botocore.exceptions import BotoCoreError, ClientError
from urllib3.response import HTTPResponse

from plataforma_datos.orquestacion import presupuesto_almacen as presupuesto
from plataforma_datos.orquestacion.almacen_s3 import (
    ERROR_DISPONIBILIDAD,
    AlmacenS3,
    AlmacenS3NoDisponible,
    _comprobar_plazo,
)
from plataforma_datos.orquestacion.claves_almacen_s3 import _etag, _exigir
from plataforma_datos.orquestacion.configuracion_almacen_s3 import ConfiguracionAlmacenS3
from plataforma_datos.orquestacion.publicaciones_almacen import decodificar
from plataforma_datos.orquestacion.rotacion_almacen import PUBLICACIONES, SALDO, Pieza

POR_PAGINA = 1000
MAX_PAGINAS = 100
MAX_XML = 4 * 1024 * 1024
MAX_CURSOR = 4096
MAX_CLAVE = 1024
PLAZO = 60
TOPES = {SALDO: presupuesto.MAX_REGISTRO, PUBLICACIONES: presupuesto.MAX_PUBLICACIONES}


def _fila(registro: dict) -> tuple[str, Pieza]:
    clave = registro.get("Key")
    _exigir(
        isinstance(clave, str) and 0 < len(clave) <= MAX_CLAVE and re.fullmatch(r"[A-Za-z0-9._/-]+", clave) is not None
    )
    _exigir(not clave.startswith("/") and ".." not in clave.split("/"))
    tamano = registro.get("Size")
    fecha = registro.get("LastModified")
    etag = registro.get("ETag")
    _etag(etag)
    _exigir(isinstance(fecha, datetime) and fecha.utcoffset() is not None)
    _exigir(type(tamano) is int and tamano >= 0 and registro.get("StorageClass") == "STANDARD")
    return clave, Pieza(tamano, etag, fecha.astimezone(UTC))


def _pagina(respuesta: dict, bucket: str, indice: dict[str, Pieza]) -> str | None:
    _exigir(respuesta.get("Name") == bucket and respuesta.get("IsTruncated") in (True, False))
    _exigir(not respuesta.get("CommonPrefixes") and not respuesta.get("Prefix") and not respuesta.get("Delimiter"))
    filas = respuesta.get("Contents", [])
    _exigir(type(filas) is list and len(filas) <= POR_PAGINA and len(filas) == respuesta.get("KeyCount"))
    anterior = next(reversed(indice), "")
    for fila in filas:
        clave, pieza = _fila(fila)
        _exigir(clave > anterior)
        indice[clave] = pieza
        anterior = clave
    cursor = respuesta.get("NextContinuationToken")
    if respuesta["IsTruncated"] is True:
        _exigir(bool(filas) and isinstance(cursor, str) and 0 < len(cursor) <= MAX_CURSOR and cursor.isascii())
    else:
        _exigir(respuesta["IsTruncated"] is False and cursor is None)
    return cursor


class AlmacenRotacionS3(AlmacenS3):
    """Permite dos controles cerrados, el recuento y una retirada por petición, sin reenvíos."""

    def __init__(self, configuracion: ConfiguracionAlmacenS3) -> None:
        _exigir(configuracion.limite_bytes is not None)
        super().__init__(configuracion)
        self.prefijo = self._nombre("")
        self.limite = configuracion.limite_bytes
        self._registradas: set[str] = set()
        self._cierre: bytes | None = None
        self._consulta: dict[str, str] | None = None
        self._retirada: str | None = None

    def _validar_operacion(self, request: AWSPreparedRequest) -> None:
        url = urlsplit(request.url)
        origen = urlsplit(self._configuracion.endpoint)
        _exigir(url.scheme == origen.scheme and url.netloc == origen.netloc and not url.fragment)
        raiz = "/" + self._configuracion.bucket
        if self._consulta is not None:
            _exigir(request.method == "GET" and url.path == raiz and self._retirada is None)
            pares = parse_qsl(url.query, keep_blank_values=True, strict_parsing=True, errors="strict")
            _exigir(len(pares) == len(self._consulta) and dict(pares) == self._consulta)
        else:
            _exigir(request.method == "DELETE" and not url.query and self._retirada in self._registradas)
            _exigir(url.path == raiz + "/" + self.prefijo + self._retirada)

    def _enviar(self, request: AWSPreparedRequest, **opciones: object) -> AWSResponse:
        if self._retirada is None and self._consulta is None:
            return super()._enviar(request, **opciones)
        self._validar_operacion(request)
        _exigir(self._plazo_peticion is not None and self._ultimo_envio is None)
        self._ultimo_envio = request.url
        _comprobar_plazo(self._plazo_peticion)
        for nombre, valor in self._identidad.items():
            request.headers[nombre] = valor
        _exigir(not any(k.lower() == "x-amz-user-agent" for k in request.headers))
        request.stream_output = True
        respuesta = self._cliente._endpoint.http_session.send(request)
        self._ultima_respuesta = respuesta
        esperado = HTTPStatus.OK if self._consulta is not None else HTTPStatus.NO_CONTENT
        if respuesta.status_code != esperado:
            raise AlmacenS3NoDisponible(ERROR_DISPONIBILIDAD)
        _exigir(respuesta.headers.get("content-encoding", "identity").lower() == "identity")
        cuerpo = respuesta.raw.read(MAX_XML + 1, decode_content=False) if self._consulta is not None else b""
        _exigir(len(cuerpo) <= MAX_XML)
        _comprobar_plazo(self._plazo_peticion)
        return AWSResponse(
            request.url, esperado, respuesta.headers, HTTPResponse(body=io.BytesIO(cuerpo), preload_content=False)
        )

    def _listar_pagina(self, cursor: str | None) -> dict:
        self._consulta = {"list-type": "2", "max-keys": str(POR_PAGINA), "encoding-type": "url"}
        parametros = {}
        if cursor:
            self._consulta["continuation-token"] = cursor
            parametros["ContinuationToken"] = cursor
        try:
            with self._peticion("", self._plazo_de_operacion(PLAZO)):
                return self._cliente.list_objects_v2(
                    Bucket=self._configuracion.bucket, MaxKeys=POR_PAGINA, **parametros
                )
        except (BotoCoreError, ClientError, OSError):
            raise AlmacenS3NoDisponible(ERROR_DISPONIBILIDAD) from None
        finally:
            self._consulta = None

    def listar(self) -> dict[str, Pieza]:
        """Cuenta también objetos ajenos a la ruta del producto sin dar permiso para retirarlos.

        Returns:
            Inventario completo ordenado por clave física.

        Raises:
            AlmacenS3NoDisponible: Si el listado desborda el límite de páginas.
        """
        self._comprobar_abierto()
        inventario = {}
        cursor = None
        vistos = set()
        for _ in range(MAX_PAGINAS):
            respuesta = self._listar_pagina(cursor)
            cursor = _pagina(respuesta, self._configuracion.bucket, inventario)
            if cursor is None:
                return inventario
            _exigir(cursor not in vistos)
            vistos.add(cursor)
        raise AlmacenS3NoDisponible(ERROR_DISPONIBILIDAD)

    def leer(self, clave: str) -> tuple[bytes, str]:
        """Lee únicamente uno de los dos controles de capacidad previamente inicializados.

        Returns:
            Contenido y revisión actual. Ningún fallo significa un control vacío.
        """
        self._comprobar_abierto()
        _exigir(clave in TOPES)
        dato = self._leer_control(clave, TOPES[clave])
        _exigir(dato is not None)
        return dato

    def cambiar(self, clave: str, datos: bytes, etag: str) -> bool:
        """Realiza una sustitución condicional sin crear ni reiniciar controles ausentes.

        Returns:
            Si hubo confirmación del proveedor. El llamante coteja el cuerpo tras cada sustitución.
        """
        self._comprobar_abierto()
        _exigir(clave in TOPES and type(datos) is bytes and 0 < len(datos) <= TOPES[clave])
        _etag(etag)
        if clave == PUBLICACIONES:
            decodificar(datos)
            return self._poner_control(clave, datos, {"IfMatch": etag})
        self._registradas.clear()
        self._cierre = None
        try:
            presupuesto.saldo(datos, self.limite)
            cierre = None
        except presupuesto.SinCapacidad:
            presupuesto.saldo(datos, self.limite, habilitado=False)
            cierre = datos
        respuesta = self._poner_control(clave, datos, {"IfMatch": etag})
        if respuesta is True:
            self._cierre = cierre
        return respuesta

    def acotar(self, pausa: tuple[bytes, str], candidatas: frozenset[str], protegidas: frozenset[str]) -> None:
        """Consume la pausa y autoriza una sola vez exactamente las claves comprobadas."""
        self._comprobar_abierto()
        cierre, self._cierre = self._cierre, None
        self._registradas.clear()
        _exigir(cierre is not None and cierre == pausa[0] and self.leer(SALDO) == pausa)
        _, _, registro = presupuesto.saldo(cierre, self.limite, habilitado=False)
        _exigir(bool(protegidas) and not candidatas & protegidas and (candidatas | protegidas) <= registro.keys())
        self._registradas = set(candidatas)

    def retirar(self, clave: str) -> None:
        """Admite una única clave renovable confirmada en la pausa de este cliente.

        Raises:
            AlmacenS3NoDisponible: Si la respuesta es incierta. El próximo ciclo relee todo.
        """
        self._comprobar_abierto()
        _exigir(presupuesto.renovable(clave) and clave in self._registradas)
        self._retirada = clave
        confirmada = False
        try:
            with self._peticion("", self._plazo_de_operacion(PLAZO)):
                self._cliente.delete_object(Bucket=self._configuracion.bucket, Key=self.prefijo + clave)
            confirmada = True
        except (BotoCoreError, ClientError, OSError):
            raise AlmacenS3NoDisponible(ERROR_DISPONIBILIDAD) from None
        finally:
            self._retirada = None
            self._registradas.discard(clave)
            if not confirmada:
                self._registradas.clear()
