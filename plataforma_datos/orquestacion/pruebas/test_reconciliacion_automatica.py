"""El puente del proveedor admite solo un acuse privado, exacto y de esta promoción."""

import hashlib
import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from plataforma_datos.orquestacion.adaptador_versiones import AdaptadorVersiones
from plataforma_datos.orquestacion.contrato_activacion import ErrorActivacion, EstadoDespliegueAtrasado

VERSION = "11111111-1111-4111-8111-111111111111"
DEPLOY = "22222222-2222-4222-8222-222222222222"
ANTERIOR = "33333333-3333-4333-8333-333333333333"


def _constancia(caso: str, solicitud: Path, destino: Path) -> None:
    digest = hashlib.sha256(os.fsencode(str(solicitud)) + b"\x00" + solicitud.read_bytes()).hexdigest()
    acuse = {
        "version": 1,
        "sha256Solicitud": digest,
        "versionId": VERSION,
        "deploymentId": DEPLOY,
        "anteriorDeploymentId": ANTERIOR,
    }
    cambios = {
        "digest": ("sha256Solicitud", "0" * 64),
        "version": ("versionId", DEPLOY),
        "anterior": ("anteriorDeploymentId", DEPLOY),
        "reutilizado": ("deploymentId", ANTERIOR),
        "adicional": ("otro", "no"),
        "booleano": ("version", True),
    }
    if caso in cambios:
        clave, valor = cambios[caso]
        acuse[clave] = valor
    if caso == "enlace":
        destino.symlink_to(solicitud)
    elif caso == "fifo":
        os.mkfifo(destino, 0o600)
    elif caso != "ausente":
        destino.write_text(json.dumps(acuse), encoding="utf-8")
        destino.chmod(0o644 if caso == "permisos" else 0o600)


class PuenteAcuseTest(unittest.TestCase):
    """El proceso de versiones vincula su respuesta a una sola petición privada."""

    def _probar(self, caso: str, *, codigo: int = 1, servicio: str = "principal") -> BaseException:
        with tempfile.TemporaryDirectory() as nombre:
            directorio = Path(nombre).resolve()
            ejecucion = SimpleNamespace(checkout=directorio, solicitud_id=VERSION)
            config = SimpleNamespace(
                ejecucion=ejecucion,
                configuracion_cloudflare=directorio / "principal.json",
                configuracion_cloudflare_cursos=directorio / "cursos.json",
            )
            adaptador = AdaptadorVersiones(config, directorio)
            adaptador.artefacto = {
                "ruta": str(directorio),
                "revisionCodigo": "a" * 40,
                "huellaPaquete": "b" * 16,
                "sha256Artefacto": "c" * 64,
            }

            def proceso(orden: list, _cwd: Path, _plazo: int, entorno: dict) -> SimpleNamespace:
                solicitud = Path(orden[-1])
                acuse_path = Path(str(solicitud) + ".acuse")
                destino = solicitud.parent
                if servicio == "principal":
                    self.assertEqual(entorno["FARO_ACUSE_PRIVADO"], "si")
                    self.assertEqual(destino.stat().st_mode & 0o777, 0o700)
                else:
                    self.assertNotIn("FARO_ACUSE_PRIVADO", entorno)
                self.assertEqual(solicitud.stat().st_mode & 0o777, 0o600)
                self.assertFalse(acuse_path.exists())
                _constancia(caso, solicitud, acuse_path)
                error = "wrangler-incierto" if caso == "red" else "estado-atrasado"
                efecto = "ninguno" if caso == "efecto" else "incierto"
                stdout = json.dumps({"version": 1, "error": error, "efecto": efecto})
                return SimpleNamespace(returncode=codigo, stdout=stdout)

            with (
                patch("plataforma_datos.orquestacion.adaptador_versiones.shutil.which", return_value="/bin/node"),
                patch("plataforma_datos.orquestacion.adaptador_versiones.ejecutar_con_plazo", side_effect=proceso),
                self.assertRaises(ErrorActivacion) as error,
            ):
                adaptador.operar("desplegar", servicio=servicio, versionId=VERSION, anteriorDeploymentId=ANTERIOR)
            self.assertFalse(any(directorio.iterdir()))
            return error.exception

    def test_solo_el_acuse_exacto_autoriza_el_tipo(self) -> None:
        """El identificador del despliegue no se imprime en la excepción."""
        error = self._probar("valido")
        self.assertIsInstance(error, EstadoDespliegueAtrasado)
        self.assertEqual(error.deployment_id, DEPLOY)
        for secreto in (VERSION, DEPLOY, ANTERIOR):
            self.assertNotIn(secreto, str(error))

    def test_rechaza_archivos_y_respuestas_inseguros(self) -> None:
        """Los errores de red y archivos ajenos nunca activan la conciliación."""
        for caso in (
            "digest",
            "version",
            "anterior",
            "reutilizado",
            "adicional",
            "booleano",
            "ausente",
            "enlace",
            "fifo",
            "permisos",
            "red",
            "efecto",
        ):
            with self.subTest(caso=caso):
                self.assertNotIsInstance(self._probar(caso), EstadoDespliegueAtrasado)
        self.assertNotIsInstance(self._probar("valido", codigo=-9), EstadoDespliegueAtrasado)
