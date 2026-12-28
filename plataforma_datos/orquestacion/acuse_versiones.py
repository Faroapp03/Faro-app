"""Lee una única constancia privada, vinculada a la petición local del mismo proceso."""

import hashlib
import os
import stat
from pathlib import Path
from typing import Any

from plataforma_datos.orquestacion.contrato_activacion import (
    ID_VERSION,
    EstadoDespliegueAtrasado,
    json_estricto,
    objeto,
    texto,
)

PRIVADO = 0o600
MAX_ACUSE = 512


def comprobar_acuse(nombre: str, solicitud_bytes: bytes, solicitud: dict[str, Any]) -> None:
    """Exige archivo exclusivo y acuse cotejado. Si se verifica, lanza la excepción tipada.

    Raises:
        EstadoDespliegueAtrasado: El acuse corresponde exactamente a la solicitud.
    """
    path = Path(nombre + ".acuse")
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(descriptor, "rb") as archivo:
            info = os.fstat(archivo.fileno())
            if not (
                stat.S_ISREG(info.st_mode)
                and info.st_nlink == 1
                and info.st_uid == os.getuid()
                and info.st_mode & 0o777 == PRIVADO
                and 0 < info.st_size <= MAX_ACUSE
            ):
                return
            contenido = archivo.read(MAX_ACUSE + 1)
        if len(contenido) != info.st_size:
            return
        acuse = objeto(json_estricto(contenido), "version,sha256Solicitud,versionId,deploymentId,anteriorDeploymentId")
        if type(acuse["version"]) is not int or acuse["version"] != 1:
            return
        esperado = hashlib.sha256(os.fsencode(nombre) + b"\x00" + solicitud_bytes).hexdigest()
        if acuse["sha256Solicitud"] != esperado:
            return
        for clave in ("versionId", "deploymentId", "anteriorDeploymentId"):
            texto(acuse[clave], ID_VERSION)
        if (
            acuse["versionId"] == solicitud.get("versionId")
            and acuse["anteriorDeploymentId"] == solicitud.get("anteriorDeploymentId")
            and acuse["deploymentId"] != acuse["anteriorDeploymentId"]
        ):
            raise EstadoDespliegueAtrasado(acuse["versionId"], acuse["deploymentId"], acuse["anteriorDeploymentId"])
    except EstadoDespliegueAtrasado:
        raise
    except (OSError, ValueError):
        return
