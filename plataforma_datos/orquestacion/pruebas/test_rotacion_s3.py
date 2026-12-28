"""Transporte de la rotación con el SDK real y respuestas locales de prueba."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from botocore.awsrequest import AWSPreparedRequest, AWSResponse

from plataforma_datos.comun import perfil_web, red
from plataforma_datos.orquestacion import presupuesto_almacen as p
from plataforma_datos.orquestacion.almacen_rotacion_s3 import AlmacenRotacionS3
from plataforma_datos.orquestacion.pruebas.test_almacen_s3 import BUCKET, CLAVE, PREFIJO, configuracion, http

PIEZA = "productos/" + CLAVE
RESGUARDO = "productos/blobs/" + "1" * 64
OTRA = "productos/blobs/" + "2" * 64
PREF = PREFIJO + "/compacto/v2/"
LIMITE = 6_000_000_000
ORIGEN = f"https://almacen.example/{BUCKET}"
FECHA = "2026-12-01T12:15:00Z"


def pagina(nombres: list[str], siguiente: str = "") -> bytes:
    """Construye la respuesta de ListObjectsV2.

    Returns:
        XML sintético limitado al lote actual.
    """
    cursor = f"<NextContinuationToken>{siguiente}</NextContinuationToken>" if siguiente else ""
    contenido = "".join(
        f'<Contents><Key>{k}</Key><Size>1500</Size><ETag>"abc"</ETag>'
        f"<LastModified>{FECHA}</LastModified><StorageClass>STANDARD</StorageClass></Contents>"
        for k in nombres
    )
    return (
        f'<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>{BUCKET}</Name>'
        f"<KeyCount>{len(nombres)}</KeyCount><MaxKeys>1000</MaxKeys><IsTruncated>{str(bool(siguiente)).lower()}"
        f"</IsTruncated><EncodingType>url</EncodingType>{cursor}{contenido}</ListBucketResult>"
    ).encode()


class PruebaRotacionS3(unittest.TestCase):
    """Pruebas del listado completo y la única operación de retirada admitida."""

    def setUp(self) -> None:
        """Aísla identidad, tiempo y red del cliente."""
        self.instante = 0.0
        self.enterContext(patch("botocore.response.StreamingBody.set_socket_timeout", autospec=True))
        self.enterContext(patch.object(red, "PAUSAS", red.PausasPorDominio(lambda: self.instante, self._avance)))
        identidad = Path(self.enterContext(tempfile.TemporaryDirectory())) / "identidad.json"
        identidad.write_text(
            json.dumps({"version": 1, "identidad": perfil_web.identidad_publica(perfil_web.perfil_chrome())})
        )
        self.enterContext(patch.object(perfil_web, "RUTA_IDENTIDAD", identidad))
        self.almacen = self.enterContext(AlmacenRotacionS3(configuracion(limite_bytes=LIMITE)))
        self.peticiones = []
        self.respuestas = []
        self.enterContext(patch.object(self.almacen._cliente._endpoint.http_session, "send", side_effect=self._enviar))

    def _avance(self, n: float) -> None:
        self.instante += n

    def _enviar(self, peticion: AWSPreparedRequest) -> AWSResponse:
        self.peticiones.append(peticion)
        self.assertIn("Authorization", peticion.headers)
        estado, cuerpo = self.respuestas.pop(0)
        respuesta = http(peticion, estado, cuerpo)
        if peticion.method == "GET":
            respuesta.headers["etag"] = '"confirmado"'
        return respuesta

    def test_lista_la_cuenta_completa_incluidos_otros_prefijos(self) -> None:
        """Una continuación opaca viaja solo a la misma cuenta y nunca se filtra por directorio."""
        self.respuestas = [(200, pagina(["anterior/archivo"], "n+/=a")), (200, pagina([PREF + PIEZA]))]
        datos = self.almacen.listar()
        self.assertEqual(list(datos), ["anterior/archivo", PREF + PIEZA])
        self.assertEqual(datos[PREF + PIEZA].tamano, 1500)
        self.assertEqual(datos[PREF + PIEZA].etag, '"abc"')
        self.assertEqual(self.almacen.prefijo, PREF)
        for n, r in enumerate(self.peticiones):
            self.assertEqual(r.method, "GET")
            self.assertEqual(r.url.partition("?")[0], ORIGEN)
            consulta = parse_qs(urlsplit(r.url).query)
            self.assertEqual(consulta.get("continuation-token"), ["n+/=a"] if n else None)
            self.assertNotIn("prefix", consulta)
            self.assertEqual(consulta["list-type"], ["2"])

    def test_falla_sin_asumir_que_el_recuento_parcial_esta_completo(self) -> None:
        """Faltan continuaciones, se repiten marcas o cambian las expectativas de los objetos."""
        valida = pagina(["k"])
        for respuestas in (
            [(200, pagina(["k"], "otra")), (200, pagina(["k"]))],
            [(200, pagina(["k"], "otra")), (200, pagina(["l"], "otra"))],
            [(200, pagina(["k", "a"]))],
            [(200, pagina(["k", "k"]))],
            [(200, pagina(["x/../y"]))],
            [(200, valida.replace(b"<KeyCount>1", b"<KeyCount>2"))],
            [(200, valida.replace(b"false", b"true"))],
            [(200, valida.replace(b"STANDARD", b"GLACIER"))],
            [(200, valida.replace(b"1500", b"-1"))],
            [(200, valida.replace(b'"abc"', b"*"))],
            [(200, valida.replace(BUCKET.encode(), b"diferente"))],
            [(307, b"")],
            [(403, b"")],
            [(429, b"")],
            [(500, b"")],
        ):
            self.respuestas = respuestas.copy()
            with self.subTest(respuestas=respuestas), self.assertRaises((ValueError, OSError)):
                self.almacen.listar()

    def test_sin_pausa_o_con_nombre_ajeno_no_hay_peticion_de_retirada(self) -> None:
        """Tampoco se puede activar en el formato antiguo."""
        with self.assertRaises(ValueError):
            AlmacenRotacionS3(configuracion())
        for k in (PIEZA, CLAVE, PREF + PIEZA, p.CLAVE_PRESUPUESTO, "../", "referencias/mantenimiento.json"):
            with self.assertRaises(ValueError):
                self.almacen.retirar(k)
        self.assertFalse(self.peticiones)

    def _cerrar(self) -> tuple[bytes, str]:
        registradas = {PIEZA: 1500, RESGUARDO: 512, OTRA: 960}
        pausa = p.registro("a" * 64, LIMITE, 200_000, habilitado=False, renovables=registradas)
        self.respuestas = [(200, b""), (200, pausa)]
        self.assertTrue(self.almacen.cambiar(p.CLAVE_PRESUPUESTO, pausa, '"antes"'))
        self.assertEqual(self.peticiones[0].headers["If-Match"], b'"antes"')
        return pausa, '"confirmado"'

    def test_pausa_confirmada_y_solo_una_clave_registrada(self) -> None:
        """El cierre no basta. Se necesita el plan contrastado y cada permiso se consume una vez."""
        pausa = self._cerrar()
        with self.assertRaises(ValueError):
            self.almacen.retirar(PIEZA)
        self.almacen.acotar(pausa, frozenset({PIEZA}), frozenset({RESGUARDO}))
        self.respuestas = [(204, b"")]
        for k in (RESGUARDO, OTRA, "productos/blobs/" + "f" * 64):
            with self.assertRaises(ValueError):
                self.almacen.retirar(k)
        self.almacen.retirar(PIEZA)
        self.assertEqual(self.peticiones[-1].url, f"{ORIGEN}/{PREF}{PIEZA}")
        self.assertEqual(self.peticiones[-1].method, "DELETE")
        with self.assertRaises(ValueError):
            self.almacen.retirar(PIEZA)
        with self.assertRaises(ValueError):
            self.almacen.acotar(pausa, frozenset({OTRA}), frozenset({RESGUARDO}))
        self.assertEqual(len(self.peticiones), 3)

    def test_no_reenvia_un_borrado_incierto(self) -> None:
        """Un HTTP ambiguo invalida la autorización para cualquier otra clave."""
        pausa = self._cerrar()
        self.almacen.acotar(pausa, frozenset({PIEZA, OTRA}), frozenset({RESGUARDO}))
        self.respuestas = [(502, b"")]
        with self.assertRaises((ValueError, OSError)):
            self.almacen.retirar(PIEZA)
        for k in (PIEZA, OTRA):
            with self.assertRaises(ValueError):
                self.almacen.retirar(k)
        self.assertEqual(len(self.peticiones), 3)

    def test_un_plan_que_afecta_a_un_resguardo_no_da_permiso(self) -> None:
        """No basta conocer la clave para excluirla del conjunto protegido."""
        pausa = self._cerrar()
        with self.assertRaises(ValueError):
            self.almacen.acotar(pausa, frozenset({PIEZA, RESGUARDO}), frozenset({RESGUARDO}))
        with self.assertRaises(ValueError):
            self.almacen.retirar(PIEZA)

    def test_sin_lectura_identica_de_la_pausa_no_se_puede_borrar(self) -> None:
        """Un cambio de revisión en el proveedor invalida el cierre."""
        pausa = self._cerrar()
        with self.assertRaises(ValueError):
            self.almacen.acotar((pausa[0], '"otra"'), frozenset({PIEZA}), frozenset({RESGUARDO}))
        with self.assertRaises(ValueError):
            self.almacen.retirar(PIEZA)
