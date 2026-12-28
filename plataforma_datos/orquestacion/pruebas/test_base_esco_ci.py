"""Entrega privada de la base ESCO para un checkout de pruebas vacío."""

import hashlib
import io
import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

from plataforma_datos.comun.nucleo import Descarga
from plataforma_datos.orquestacion import base_esco_ci as ci


class PruebaBaseEscoCi(unittest.TestCase):
    """La base y su informe se instalan juntos y con las expectativas del código."""

    def setUp(self) -> None:
        """Una instalación sin estado y las huellas de dos entradas conocidas."""
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.raiz = Path(carpeta.name).resolve()
        self.base = b"contenido de la base para el ensayo de transporte"
        self.sha = hashlib.sha256(self.base).hexdigest()
        self.original = hashlib.sha256(b"captura fijada").hexdigest()
        huellas = self.raiz / ci.HUELLAS
        huellas.parent.mkdir(parents=True)
        huellas.write_text(f"{self.original}  {ci.CAPTURA}\n")
        self.informe = json.dumps({"sha256_sqlite": self.sha, "sha256_original": self.original}).encode()

    def paquete(self, base: bytes, informe: bytes) -> bytes:
        """Construye un ZIP pequeño con los mismos nombres que la distribución.

        Returns:
            Bytes del activo privado.
        """
        salida = io.BytesIO()
        with zipfile.ZipFile(salida, "w") as z:
            z.writestr(ci.BASE.name, base)
            z.writestr("validacion.json", informe)
        return salida.getvalue()

    def test_instalacion_exacta_y_destino_exclusivo(self) -> None:
        """El segundo intento conserva un directorio que ya pertenece al checkout."""
        paquete = self.paquete(self.base, self.informe)
        ci._instalar(self.raiz, paquete, self.sha)
        self.assertEqual((self.raiz / ci.BASE).read_bytes(), self.base)
        with self.assertRaises(ValueError):
            ci._instalar(self.raiz, paquete, self.sha)
        self.assertEqual((self.raiz / ci.BASE).with_name("validacion.json").read_bytes(), self.informe)

    def test_base_o_informe_alterado_no_se_instalan(self) -> None:
        """Aunque el ZIP sea legible, ambas huellas se cotejan antes de promover el directorio."""
        for paquete in (
            self.paquete(b"otro", self.informe),
            self.paquete(self.base, self.informe.replace(self.original.encode(), b"0" * 64)),
        ):
            with self.subTest(), self.assertRaises(ValueError):
                ci._instalar(self.raiz, paquete, self.sha)
            self.assertFalse((self.raiz / ci.BASE).parent.exists())

    def test_paquete_local_sin_cuenta_ni_red(self) -> None:
        """Un ZIP con espacios y Unicode se verifica e instala sin consultar GitHub."""
        carpeta = self.raiz / "datos"
        carpeta.mkdir()
        (carpeta / "manifiesto.json").write_text(
            json.dumps({"esco.json": {"origenes": {ci.BASE.as_posix(): self.sha}}})
        )
        archivo = self.raiz / "Verificación ESCO.zip"
        archivo.write_bytes(self.paquete(self.base, self.informe))
        with (
            patch.dict(os.environ, {}, clear=True),
            patch.object(ci, "RAIZ", self.raiz),
            patch.object(ci, "HUELLA_ZIP", hashlib.sha256(archivo.read_bytes()).hexdigest()),
            patch.object(ci, "_paquete") as descargar,
        ):
            self.assertEqual(ci.main(["--archivo", str(archivo)]), 0)
            descargar.assert_not_called()
        self.assertEqual((self.raiz / ci.BASE).read_bytes(), self.base)

    def test_zip_local_no_admite_enlaces_archivos_ajenos_o_excesivos(self) -> None:
        """Un fallo de integridad no permite pasar automáticamente a la descarga."""
        archivo = self.raiz / "base.zip"
        archivo.write_bytes(self.paquete(self.base, self.informe))
        enlace = self.raiz / "enlace"
        enlace.symlink_to(archivo)
        with patch.object(ci, "_paquete") as descargar:
            with self.assertRaises(ValueError):
                ci._archivo_local(archivo)
            with patch.object(ci, "HUELLA_ZIP", hashlib.sha256(archivo.read_bytes()).hexdigest()):
                with self.assertRaises(ValueError):
                    ci._archivo_local(enlace)
                with patch.object(ci, "MAX_ZIP", archivo.stat().st_size - 1), self.assertRaises(ValueError):
                    ci._archivo_local(archivo)
            descargar.assert_not_called()
        self.assertFalse((self.raiz / ci.BASE).exists())

    def test_solo_la_api_recibe_el_token(self) -> None:
        """La descarga firmada se solicita de nuevo sin autenticación del repositorio."""
        api = "https://api.github.com/repos/entidad/ejemplo/releases/assets/12"
        cdn = "https://release-assets.githubusercontent.com/paquete"
        redireccion = HTTPError(api, 302, "Found", {"Location": cdn}, None)
        with patch.object(ci, "descargar_url", side_effect=[redireccion, Descarga(b"bytes", cdn, "")]) as pedir:
            self.assertEqual(ci._descargar_activo(api, "lectura", 5), b"bytes")
            self.assertEqual(pedir.call_args_list[0].args[1]["Authorization"], "Bearer lectura")
            self.assertEqual(pedir.call_args_list[1].args, (cdn,))
            self.assertFalse(pedir.call_args_list[1].kwargs["seguir_redirecciones"])

    def test_destino_ajeno_no_recibe_peticion(self) -> None:
        """Solo se aceptan los dominios HTTPS de entrega de activos."""
        api = "https://api.github.com/repos/entidad/ejemplo/releases/assets/12"
        redireccion = HTTPError(api, 302, "Found", {"Location": "https://tercero.example/otro"}, None)
        with patch.object(ci, "descargar_url", side_effect=redireccion) as pedir, self.assertRaises(ValueError):
            ci._descargar_activo(api, "lectura", 5)
        self.assertEqual(pedir.call_count, 1)

    def test_descarga_publica_no_envia_autorizacion(self) -> None:
        """El activo público se consulta sin una cabecera de credencial vacía."""
        api = "https://api.github.com/repos/entidad/ejemplo/releases/assets/12"
        cdn = "https://release-assets.githubusercontent.com/paquete"
        redireccion = HTTPError(api, 302, "Found", {"Location": cdn}, None)
        with patch.object(ci, "descargar_url", side_effect=[redireccion, Descarga(b"bytes", cdn, "")]) as pedir:
            self.assertEqual(ci._descargar_activo(api, "", 5), b"bytes")
            self.assertNotIn("Authorization", pedir.call_args_list[0].args[1])
            self.assertEqual(pedir.call_args_list[1].args, (cdn,))

    def test_publicacion_ajena_o_digest_incorrecto_no_instala(self) -> None:
        """El modo público coteja exactamente el nombre y la huella del activo."""
        metadata = {
            "tag_name": ci.ETIQUETA,
            "draft": False,
            "assets": [{"name": f"esco-{self.sha}.zip", "id": 12, "size": 5, "digest": "sha256:" + "0" * 64}],
        }
        with patch.object(ci, "descargar_url", return_value=Descarga(json.dumps(metadata).encode(), "", "")) as pedir:
            with patch.object(ci, "_descargar_activo", return_value=b"bytes"), self.assertRaises(ValueError):
                ci._paquete("entidad/ejemplo", "", self.sha)
            self.assertNotIn("Authorization", pedir.call_args.args[1])
