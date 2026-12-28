"""Lee y hashea el manifiesto público sin aceptar redirecciones ni compresión."""

import hashlib
import re
import ssl
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from http import HTTPStatus

from urllib3 import PoolManager
from urllib3.exceptions import ConnectTimeoutError, HTTPError, ProtocolError, ReadTimeoutError
from urllib3.util import Timeout

from plataforma_datos.comun.confianza_tls import contexto_tls
from plataforma_datos.comun.red import turno_por_dominio
from plataforma_datos.orquestacion import diagnostico_manifiesto as diagnostico
from plataforma_datos.orquestacion import diario_mantenimiento as diario
from plataforma_datos.orquestacion import transporte_mantenimiento as transporte

MAX_MANIFIESTO_WEB_BYTES = 8 * 1024 * 1024
TAM_BLOQUE = 4096
MAX_REINTENTOS_ROTACION = 2
RUTA_MANIFIESTO_WEB = "/firmas/manifiesto.json"


@dataclass(frozen=True)
class Limites:
    """Presupuesto monotónico y límites de conexión del cliente."""

    conexion: float
    lectura: float
    restante: Callable[[float], float]


def corte_transitorio(error: HTTPError) -> bool:
    """Limita la repetición a tiempos agotados y cortes de conexión identificados.

    Returns:
        True únicamente para esos fallos. NewConnectionError y sus errores DNS heredan de ConnectTimeoutError.
    """
    if type(error) in (ReadTimeoutError, ConnectTimeoutError):
        return True
    cortes = (ConnectionResetError, ConnectionAbortedError, BrokenPipeError)
    return isinstance(error, ProtocolError) and any(isinstance(causa, cortes) for causa in error.args)


def huella_de_rotacion(identidad: Mapping[str, str], origen: str, plazo: float, limites: Limites) -> str | None:
    """Aísla cada lectura de la rotación y admite hasta dos reintentos dentro del plazo original.

    Returns:
        La huella verificada o None si se exige identificación privada.

    Raises:
        HTTPError: Se agotaron los intentos o el fallo no permite reintentar.
    """

    def leer() -> str | None:
        limites.restante(plazo)
        with PoolManager(
            num_pools=1, maxsize=1, block=True, cert_reqs=ssl.CERT_REQUIRED, ssl_context=contexto_tls()
        ) as publico:
            transporte.configurar(publico)
            return huella_publica(publico, identidad, origen, plazo, limites)

    for _ in range(MAX_REINTENTOS_ROTACION):
        try:
            return leer()
        except HTTPError as error:
            if not corte_transitorio(error):
                raise
            limites.restante(plazo)
            diario.anotar("manifiesto-web", "reintento", categoria="transporte", canal="publico")
    return leer()


def huella_publica(
    http: PoolManager, identidad: Mapping[str, str], origen: str, plazo: float, limites: Limites
) -> str | None:
    """Obtiene la huella o identifica el portal privado mediante su cabecera explícita.

    Returns:
        SHA-256 de los bytes o None si el portal privado exige la prueba OIDC.
    """
    url = origen + RUTA_MANIFIESTO_WEB
    with turno_por_dominio(url, hasta=plazo):
        restante = limites.restante(plazo)
        respuesta = http.request(
            "GET",
            url,
            headers={**identidad, "Accept-Encoding": "identity", "Cache-Control": "no-cache"},
            redirect=False,
            retries=False,
            preload_content=False,
            decode_content=False,
            timeout=Timeout(
                total=restante, connect=min(limites.conexion, restante), read=min(limites.lectura, restante)
            ),
            pool_timeout=restante,
        )
        try:
            limites.restante(plazo)
            if respuesta.status == HTTPStatus.FORBIDDEN and respuesta.headers.get("x-faro-portal") == "privado":
                diagnostico.portal_privado()
                return None
            diagnostico.exigir(respuesta.status == HTTPStatus.OK, "http", "publico", http=respuesta.status)
            diagnostico.exigir(
                respuesta.headers.get("content-encoding", "identity").lower() == "identity",
                "codificacion",
                "publico",
                http=respuesta.status,
            )
            longitud = respuesta.headers.get("content-length")
            if longitud is not None:
                diagnostico.exigir(re.fullmatch(r"0|[1-9][0-9]{0,9}", longitud) is not None, "longitud", "publico")
                diagnostico.exigir(int(longitud) <= MAX_MANIFIESTO_WEB_BYTES, "longitud", "publico")
            huella, total = hashlib.sha256(), 0
            while True:
                restante = limites.restante(plazo)
                conexion = respuesta.connection
                if conexion is not None and conexion.sock is not None:
                    conexion.sock.settimeout(min(limites.lectura, restante))
                bloque = respuesta.read1(min(TAM_BLOQUE, MAX_MANIFIESTO_WEB_BYTES - total + 1), decode_content=False)
                limites.restante(plazo)
                if not bloque:
                    break
                total += len(bloque)
                diagnostico.exigir(total <= MAX_MANIFIESTO_WEB_BYTES, "longitud", "publico")
                huella.update(bloque)
            diagnostico.exigir(total > 0 and (longitud is None or total == int(longitud)), "cuerpo", "publico")
            return huella.hexdigest()
        finally:
            respuesta.close()
            respuesta.release_conn()
