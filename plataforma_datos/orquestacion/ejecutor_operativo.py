"""Ejecuta o reenvía un trabajo privado sin repetir el motor tras un comienzo incierto.

El bootstrap prepara las dependencias del mismo checkout autorizado antes de adquirir secretos. El candidato
se ejecuta en otro proceso con entorno filtrado; solo el supervisor conserva las capacidades HTTP/almacén.
La conservación de contenido, índice y referencia CAS precede siempre a la llamada de retorno. No activa datos.
"""

import json
import os
import shutil
import stat
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

from plataforma_datos.comun import instante_del_ciclo
from plataforma_datos.comun.nucleo import RAIZ, ErrorFuente
from plataforma_datos.orquestacion import (
    diagnostico_tras_rechazo,
    mantenimiento_acotado,
    movimientos_de_cursos,
    punto_de_retorno,
    reanudacion_de_entradas,
    recuperar_ediciones,
    ultimo_fallo,
    vigilancia_almacen,
)
from plataforma_datos.orquestacion import diario_mantenimiento as diario
from plataforma_datos.orquestacion.actualizar import entorno_de_las_ordenes
from plataforma_datos.orquestacion.almacen_artefactos import guardar_artefacto
from plataforma_datos.orquestacion.almacen_generaciones import guardar_generacion, recuperar_generacion
from plataforma_datos.orquestacion.almacen_s3 import AlmacenS3
from plataforma_datos.orquestacion.almacen_trabajos import (
    MAX_RECIBO_BYTES,
    VERSION_RECIBO_CATALOGO,
    VERSION_RECIBO_CONSERVADOS,
    AlmacenTrabajos,
    conservar_trabajo,
    leer_referencia,
    recuperar_trabajo,
)
from plataforma_datos.orquestacion.aprovisionar_candidato import aprovisionar_candidato
from plataforma_datos.orquestacion.bloqueo_al_empezar import levantar_al_empezar
from plataforma_datos.orquestacion.causas_del_ciclo import registrar_generacion_no_conservada, registrar_paquete
from plataforma_datos.orquestacion.cliente_mantenimiento import ClienteMantenimientoGitHub
from plataforma_datos.orquestacion.configuracion_ejecutor_operativo import (
    ERROR as ERROR,
)
from plataforma_datos.orquestacion.configuracion_ejecutor_operativo import (
    VARIANTES_CLOUDFLARE as VARIANTES_CLOUDFLARE,
)
from plataforma_datos.orquestacion.configuracion_ejecutor_operativo import (
    ConfiguracionEjecutorOperativo as ConfiguracionEjecutorOperativo,
)
from plataforma_datos.orquestacion.configuracion_ejecutor_operativo import (
    ErrorEjecucionOperativa as ErrorEjecucionOperativa,
)
from plataforma_datos.orquestacion.configuracion_ejecutor_operativo import (
    _exigir,
)
from plataforma_datos.orquestacion.dependencias_candidato import enlazar_dependencias as _dependencias
from plataforma_datos.orquestacion.espacio_de_trabajo import comprobar_espacio_de_trabajo, medir_minimo
from plataforma_datos.orquestacion.espacio_de_trabajo import crear_directorio_job as _directorio_job
from plataforma_datos.orquestacion.fin_del_motor import MotorSinRecibo, exigir_recibo
from plataforma_datos.orquestacion.generacion_operativa import SHA256 as HUELLA
from plataforma_datos.orquestacion.generacion_operativa import CotaDeExportacion, exportar_generacion
from plataforma_datos.orquestacion.herencia_del_entorno import firma_de_la_web
from plataforma_datos.orquestacion.hora_limite_del_motor import VARIABLE as HORA_LIMITE
from plataforma_datos.orquestacion.ordenes_de_la_actualizacion import COMPLETAR_RENOMBRES, SI
from plataforma_datos.orquestacion.procesos import ejecutar_con_plazo
from plataforma_datos.orquestacion.recibo_del_ejecutor import _json, _resumen

PLAZO_CANDIDATO_S = 290 * 60
PLAZO_VALIDACION_S = 30
PLAZO_ARTEFACTO_S = 300
MAX_RESUMEN_ARTEFACTO_BYTES = 4096
CAMPOS_RECIBO = {"version", "accion", "resultado", "veredicto", "terminadoEn", "estado", "huellaPaquete", "error"}
VALIDADOR = "herramientas/mantenimiento/comprobar-recibo.ts"
EXPORTADOR = "herramientas/web/construir.ts"


def _leer_archivo(ruta: Path) -> bytes:
    descriptor = os.open(ruta, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    with os.fdopen(descriptor, "rb") as archivo:
        estado = os.fstat(archivo.fileno())
        _exigir(stat.S_ISREG(estado.st_mode) and estado.st_nlink == 1 and estado.st_size <= MAX_RECIBO_BYTES)
        contenido = archivo.read(MAX_RECIBO_BYTES + 1)
    _exigir(0 < len(contenido) <= MAX_RECIBO_BYTES)
    return contenido


def _escribir_exclusivo(ruta: Path, contenido: bytes) -> None:
    with tempfile.NamedTemporaryFile(dir=ruta.parent, prefix=".recibo-", delete=False) as archivo:
        temporal = Path(archivo.name)
        try:
            archivo.write(contenido)
            archivo.flush()
            os.fsync(archivo.fileno())
            os.link(temporal, ruta, follow_symlinks=False)
        finally:
            temporal.unlink()


RELOJ_DEL_ENSAYO = ("FARO_HOY", instante_del_ciclo.VARIABLE)


def _entorno(directorio: Path) -> dict[str, str]:
    hogar, temporal = directorio / "hogar", directorio / "temporales"
    hogar.mkdir()
    temporal.mkdir()
    entorno = entorno_de_las_ordenes(os.environ)
    for variable in RELOJ_DEL_ENSAYO:
        entorno.pop(variable, None)
    entorno["HOME"] = str(hogar)
    entorno["TMPDIR"] = str(temporal)
    entorno.setdefault("PATH", os.defpath)
    return entorno


def _validar_recibo(raiz_codigo: Path, ruta: Path, entorno: dict[str, str]) -> None:
    nodo = shutil.which("node", path=entorno["PATH"])
    _exigir(nodo is not None and (raiz_codigo / VALIDADOR).is_file())
    resultado = _proceso([nodo, str(raiz_codigo / VALIDADOR), str(ruta)], raiz_codigo, PLAZO_VALIDACION_S, entorno)
    _exigir(resultado.returncode == 0)


def _proceso(orden: list[str], raiz: Path, plazo: float, entorno: dict[str, str]) -> subprocess.CompletedProcess[str]:
    try:
        return ejecutar_con_plazo(orden, raiz, plazo, entorno)
    except (OSError, subprocess.SubprocessError) as error:
        raise ErrorEjecucionOperativa(ERROR) from error


def _candidato(
    configuracion: ConfiguracionEjecutorOperativo, directorio: Path, entorno: dict[str, str], *, historica: bool = False
) -> bytes:
    raiz = directorio / "candidato"
    _dependencias(configuracion.checkout, raiz)
    recibo = directorio / "recibo-candidato.json"
    limite = entorno.get(HORA_LIMITE)
    plazo = max(0.0, int(limite) - time.time()) if limite is not None else PLAZO_CANDIDATO_S
    _exigir(plazo > 0)
    entradas = directorio / reanudacion_de_entradas.CARPETA
    recuperar_entradas = ["--entradas-recuperadas", str(entradas)] if (entradas / "lectores.json").is_file() else []
    del_motor = {**entorno, **firma_de_la_web(os.environ)}
    with (directorio / "motor-iniciado").open("xb") as marcador:
        marcador.write(b"1\n")
        marcador.flush()
        os.fsync(marcador.fileno())
    resultado = _proceso(
        [
            str(raiz / ".venv/bin/python"),
            "-m",
            "plataforma_datos.orquestacion.candidato",
            configuracion.accion,
            str(raiz),
            *(["--revisar-paquete-pendiente"] if configuracion.revisar_paquete_pendiente else []),
            *(["--en-paralelo"] if configuracion.en_paralelo else []),
            *(opcion for fuente in configuracion.fuentes_en_serie for opcion in ("--fuente-en-serie", fuente)),
            *recuperar_entradas,
            *(["--revalidar-historica"] if historica else ["--guardar-entradas"]),
            "--recibo",
            str(recibo),
        ],
        raiz,
        plazo,
        {**del_motor, HORA_LIMITE: limite or str(int(time.time()) + PLAZO_CANDIDATO_S), COMPLETAR_RENOMBRES: SI},
    )
    exigir_recibo(resultado.returncode, recibo.exists() or recibo.is_symlink(), ERROR)
    contenido = _json(_leer_archivo(recibo))
    _exigir(
        set(contenido)
        == CAMPOS_RECIBO
        | ({"catalogo"} if contenido.get("version") in (VERSION_RECIBO_CATALOGO, VERSION_RECIBO_CONSERVADOS) else set())
        | ({"conservados"} if contenido.get("version") == VERSION_RECIBO_CONSERVADOS else set())
        and contenido["accion"] == configuracion.accion
    )
    _exigir(resultado.returncode == (1 if contenido["resultado"] == "rechazado" else 0))
    contenido.update(solicitudId=configuracion.solicitud_id, revisionReserva=configuracion.revision_reserva)
    enriquecido = json.dumps(contenido, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    ruta = directorio / "recibo-callback.json"
    _escribir_exclusivo(ruta, enriquecido)
    _validar_recibo(raiz, ruta, entorno)
    return enriquecido


def _conservar_generacion(
    configuracion: ConfiguracionEjecutorOperativo,
    directorio: Path,
    recibo: bytes,
    referencia: dict[str, Any],
    almacen: AlmacenTrabajos,
) -> dict | None:
    resultado = _json(recibo)["resultado"]
    if resultado == "sin-pendientes":
        return referencia["baseOperativa"]
    generacion = directorio / "generacion-intento"
    try:
        with medir_minimo(directorio, "exportar-generacion"):
            resumen = exportar_generacion(directorio / "candidato", generacion, configuracion.revision_codigo)
    except (ErrorFuente, OSError, ValueError) as error:
        registrar_generacion_no_conservada(error)
        _exigir(resultado == "rechazado")
        if isinstance(error, CotaDeExportacion):
            diagnostico_tras_rechazo.anotar_cota(directorio, recibo)
        return None
    anterior = None
    if configuracion.almacen_incremental or getattr(almacen, "compacto", False) is True:
        base = referencia["baseOperativa"]
        anterior = (directorio / "generacion-base", base["revisionCodigo"], base["sha256Manifiesto"])
    if isinstance(almacen, AlmacenS3) and almacen.compacto:
        vigilancia_almacen.vigilar(generacion, configuracion.revision_codigo, resumen["sha256Manifiesto"])
    guardar_generacion(
        generacion, configuracion.revision_codigo, resumen["sha256Manifiesto"], almacen, anterior=anterior
    )
    return {"revisionCodigo": configuracion.revision_codigo, "sha256Manifiesto": resumen["sha256Manifiesto"]}


def _conservar_artefacto(
    configuracion: ConfiguracionEjecutorOperativo,
    directorio: Path,
    recibo: bytes,
    entorno: dict[str, str],
    almacen: AlmacenTrabajos,
) -> dict | None:
    contenido = _json(recibo)
    if contenido["resultado"] != "validado":
        return None
    raiz = directorio / "candidato"
    nodo = shutil.which("node", path=entorno["PATH"])
    _exigir(nodo is not None and (raiz / EXPORTADOR).is_file())
    destino = directorio / "artefacto"
    resultado = _proceso(
        [
            nodo,
            str(raiz / EXPORTADOR),
            "--destino",
            str(destino),
            "--revision-codigo",
            configuracion.revision_codigo,
            "--huella-paquete",
            contenido["huellaPaquete"],
            "--solo-nuevo",
            "--destino-cloudflare",
            configuracion.variante_cloudflare,
        ],
        raiz,
        PLAZO_ARTEFACTO_S,
        {**entorno, **firma_de_la_web(os.environ)},
    )
    salida = resultado.stdout.encode("utf-8")
    _exigir(resultado.returncode == 0 and 0 < len(salida) <= MAX_RESUMEN_ARTEFACTO_BYTES)
    resumen = _json(salida)
    _exigir(
        set(resumen) == {"version", "revisionCodigo", "huellaPaquete", "sha256Artefacto", "archivos", "bytesTotales"}
        and type(resumen["version"]) is int
        and resumen["version"] == 1
        and resumen["revisionCodigo"] == configuracion.revision_codigo
        and resumen["huellaPaquete"] == contenido["huellaPaquete"]
        and isinstance(resumen["sha256Artefacto"], str)
        and HUELLA.fullmatch(resumen["sha256Artefacto"]) is not None
        and type(resumen["archivos"]) is int
        and type(resumen["bytesTotales"]) is int
    )
    confirmado = guardar_artefacto(
        destino, configuracion.revision_codigo, contenido["huellaPaquete"], resumen["sha256Artefacto"], almacen
    )
    _exigir(confirmado == resumen)
    return {clave: resumen[clave] for clave in ("revisionCodigo", "huellaPaquete", "sha256Artefacto")}


def _reanudar(
    configuracion: ConfiguracionEjecutorOperativo,
    existente: tuple[dict, bytes],
    cliente: ClienteMantenimientoGitHub,
    almacen: AlmacenTrabajos,
) -> dict[str, Any]:
    descriptor, recibo = existente
    _exigir(
        descriptor["revisionCodigo"] == configuracion.revision_codigo and descriptor["accion"] == configuracion.accion
    )
    with tempfile.TemporaryDirectory(prefix=".reanudar-", dir=configuracion.directorio_trabajo) as nombre:
        directorio = Path(nombre)
        entorno = _entorno(directorio)
        ruta = directorio / "recibo.json"
        _escribir_exclusivo(ruta, recibo)
        _validar_recibo(RAIZ, ruta, entorno)
    conservar_trabajo(
        recibo,
        configuracion.run_id,
        configuracion.revision_codigo,
        leer_referencia(almacen),
        descriptor["generacion"],
        artefacto=descriptor.get("artefacto"),
        almacen=almacen,
    )
    resumen = _resumen(configuracion, recibo, cliente.enviar_resultado(recibo))
    trabajo = configuracion.directorio_trabajo / f"run-{configuracion.run_id}-1"
    ultimo_fallo.cerrar_rechazo(cliente, configuracion, trabajo, resumen["resultado"])
    return diagnostico_tras_rechazo.acompanar(resumen, trabajo, recibo, descriptor["generacion"])


def _entorno_del_motor(
    configuracion: ConfiguracionEjecutorOperativo,
    directorio: Path,
    referencia: dict,
    almacen: AlmacenTrabajos,
    descarga: dict,
) -> dict[str, str]:
    entorno = _entorno(directorio)
    if configuracion.reanudar_entradas:
        entorno[HORA_LIMITE] = str(int(time.time()) + PLAZO_CANDIDATO_S)
        reanudacion_de_entradas.preparar_si_pedida(configuracion, directorio, referencia, almacen)
    entorno.update(punto_de_retorno.retomar(configuracion, directorio, referencia, almacen))
    shutil.rmtree(directorio / "generacion-base" / "contenido")
    comprobar_espacio_de_trabajo(directorio, descarga["bytesTotales"], descarga["archivos"], "preparar-ensayo")
    return entorno


def _iniciar_trabajo(
    configuracion: ConfiguracionEjecutorOperativo,
    cliente: ClienteMantenimientoGitHub,
    almacen: AlmacenTrabajos,
    referencia: dict,
    reanudar: bool,
) -> Path:
    with diario.paso("permiso-inicio"):
        _exigir(not reanudar and not referencia["bloqueoOperativo"])
        directorio = _directorio_job(configuracion)
        confirmacion = cliente.confirmar_inicio(
            configuracion.solicitud_id, configuracion.revision_reserva, configuracion.accion
        )
        _exigir(confirmacion == "aplicado")
    if isinstance(almacen, AlmacenS3) and almacen.compacto:
        mantenimiento_acotado.preparar(os.environ, almacen._configuracion, cliente, solo_lectura=False)
        _exigir(leer_referencia(almacen) == referencia)
    return directorio


def ejecutar_trabajo(
    configuracion: ConfiguracionEjecutorOperativo,
    cliente: ClienteMantenimientoGitHub,
    almacen: AlmacenTrabajos,
    *,
    reanudar: bool = False,
    apoyo_fundae: Path | None = None,
) -> dict[str, Any]:
    """Conecta permiso, candidato, conservación confirmada y llamada de retorno; un índice evita repetir el motor.

    Returns:
        Resumen cerrado tras la llamada de retorno confirmada; no afirma activación.
    """
    _exigir(not configuracion.recuperacion_activacion)
    referencia = diario.leer_con_reintento("referencia", lambda: leer_referencia(almacen))
    existente = diario.leer_con_reintento(
        "buscar-recibo",
        lambda: recuperar_trabajo(
            configuracion.solicitud_id, configuracion.revision_reserva, configuracion.run_id, almacen
        ),
    )
    if existente is not None:
        with diario.paso("reanudar-recibo"):
            return _reanudar(configuracion, existente, cliente, almacen)
    referencia = referencia if reanudar else levantar_al_empezar(referencia, almacen)
    directorio = _iniciar_trabajo(configuracion, cliente, almacen, referencia, reanudar)
    base = referencia["baseOperativa"]
    diario.anotar(
        "base", "seleccionada", revisionBase=base["revisionCodigo"], sha256Manifiesto=base["sha256Manifiesto"]
    )
    with medir_minimo(directorio, "descargar-base"):
        descarga = diario.leer_con_reintento(
            "descargar-base",
            lambda: recuperar_generacion(
                directorio / "generacion-base", base["revisionCodigo"], base["sha256Manifiesto"], almacen
            ),
        )
    with diario.paso("restaurar-base"):
        comprobar_espacio_de_trabajo(directorio, descarga["bytesTotales"], descarga["archivos"], "restaurar-base")
        aprovisionar_candidato(
            configuracion.checkout,
            directorio / "candidato",
            configuracion.revision_codigo,
            directorio / "generacion-base",
            base["revisionCodigo"],
            base["sha256Manifiesto"],
            buscar_apoyo=lambda raiz, destino: recuperar_ediciones.descargar(raiz, destino, almacen),
            apoyo=apoyo_fundae,
            renovar_temarios=True,
        )
    with (
        diario.paso("motor"),
        medir_minimo(directorio, "motor"),
        punto_de_retorno.conservar(configuracion, directorio, base, almacen),
    ):
        entorno = _entorno_del_motor(configuracion, directorio, referencia, almacen, descarga)
        antes = movimientos_de_cursos.anterior(almacen, referencia, configuracion.checkout, entorno)
        recibo = _motor(configuracion, directorio, {**entorno, **punto_de_retorno.para_componer(directorio)}, cliente)
        contenido = _json(recibo)
        registrar_paquete(directorio / "candidato", contenido["resultado"])
        despues = (
            antes
            if contenido["resultado"] == "sin-pendientes"
            else movimientos_de_cursos.inventario(directorio / "candidato", entorno)
        )
        movimientos_de_cursos.comparar(antes, despues)
        diario.registrar_recibo(contenido)
    with diario.paso("conservar-generacion"):
        generacion = _conservar_generacion(configuracion, directorio, recibo, referencia, almacen)
    with diario.paso("conservar-artefacto"):
        artefacto = _conservar_artefacto(configuracion, directorio, recibo, entorno, almacen)
    if contenido["resultado"] == "validado" and generacion:
        with diario.paso("conservar-inventario"):
            movimientos_de_cursos.guardar(almacen, generacion, despues)
    trabajo = (recibo, configuracion.run_id, configuracion.revision_codigo, referencia, generacion)
    diario.conservar_con_reintento(
        "conservar-recibo", lambda: conservar_trabajo(*trabajo, artefacto=artefacto, almacen=almacen)
    )
    with diario.paso("confirmar-resultado"):
        resumen = _resumen(configuracion, recibo, cliente.enviar_resultado(recibo))
    ultimo_fallo.cerrar_rechazo(cliente, configuracion, directorio, resumen["resultado"])
    return diagnostico_tras_rechazo.acompanar(resumen, directorio, recibo, generacion)


def _motor(
    configuracion: ConfiguracionEjecutorOperativo,
    directorio: Path,
    entorno: dict[str, str],
    cliente: ClienteMantenimientoGitHub,
) -> bytes:
    """Ejecuta el motor; si no deja un recibo válido, dice al servidor por qué antes de dejar salir el fallo.

    Returns:
        El recibo enriquecido y validado.

    Raises:
        ErrorEjecucionOperativa: Si el motor no termina a tiempo o su recibo no es válido.
        MotorSinRecibo: Si una señal interrumpe el proceso o el motor termina sin recibo.
    """
    try:
        return _candidato(configuracion, directorio, entorno)
    except (ErrorEjecucionOperativa, MotorSinRecibo) as error:
        ultimo_fallo.cerrar(cliente, configuracion, ultimo_fallo.fallo_sin_recibo(error, directorio / "candidato"))
        raise
    finally:
        diario.registrar_intentos(directorio / "candidato")
