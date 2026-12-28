"""Une la exclusión del workflow de mantenimiento y el límite físico del perfil privado."""

import re
import sys
from collections.abc import Mapping
from datetime import UTC, datetime

from plataforma_datos.orquestacion.almacen_rotacion_s3 import AlmacenRotacionS3
from plataforma_datos.orquestacion.cliente_mantenimiento import ClienteMantenimientoGitHub
from plataforma_datos.orquestacion.configuracion_almacen_s3 import ConfiguracionAlmacenS3
from plataforma_datos.orquestacion.contrato_de_trabajos import exigir
from plataforma_datos.orquestacion.rotacion_almacen import ejecutar, ensayar


def validar(entorno: Mapping[str, str], config: ConfiguracionAlmacenS3, *, exigir_primer_intento: bool) -> None:
    """Exige la misma revisión para código y flujo y el grupo común en la rama protegida."""
    declarado = entorno.get("FARO_ALMACEN_ACOTADO", "")
    exigir(declarado in ("", "si", "no") and (declarado == "si") == (type(config.limite_bytes) is int))
    if declarado != "si":
        return
    repositorio = entorno.get("GITHUB_REPOSITORY", "")
    revision = entorno.get("GITHUB_SHA", "")
    exigir(re.fullmatch(r"[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+", repositorio) is not None)
    exigir(entorno.get("GITHUB_ACTIONS") == "true" and entorno.get("GITHUB_EVENT_NAME") == "workflow_dispatch")
    exigir(entorno.get("GITHUB_REF") == "refs/heads/main")
    exigir(entorno.get("GITHUB_WORKFLOW_REF") == f"{repositorio}/.github/workflows/actualizar.yml@refs/heads/main")
    exigir(re.fullmatch("[0-9a-f]{40}", revision) is not None and revision == entorno.get("GITHUB_WORKFLOW_SHA"))
    exigir(not exigir_primer_intento or entorno.get("GITHUB_RUN_ATTEMPT") == "1")


def preparar(
    entorno: Mapping[str, str],
    config: ConfiguracionAlmacenS3,
    cliente: ClienteMantenimientoGitHub,
    *,
    solo_lectura: bool,
) -> None:
    """El ensayo y la rama principal prueban los mismos lectores. Solo el segundo caso permite retirar."""
    validar(entorno, config, exigir_primer_intento=not solo_lectura)
    if entorno.get("FARO_ALMACEN_ACOTADO") != "si":
        return
    with AlmacenRotacionS3(config) as cuenta:
        if solo_lectura:
            ensayar(cuenta, cliente.huella_publicada, datetime.now(UTC))
            return
        resumen = ejecutar(cuenta, cliente.huella_publicada, datetime.now(UTC))
    print(
        f"Almacén privado. Retirados {resumen['retirados']} objetos. Liberados {resumen['liberados']} bytes. "
        f"Disponibles {resumen['disponibles']} bytes.",
        file=sys.stderr,
    )
