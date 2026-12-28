"""Ensayo de recuperación completo para decidir qué conserva cada publicación.

Son los mismos lectores que restauran un trabajo. Se registran las lecturas físicas del producto
solo si se han verificado el contenido y su pertenencia al manifiesto. Nunca se escribe en la nube.
"""

import tempfile
from dataclasses import dataclass
from pathlib import Path

from plataforma_datos.orquestacion import espacios_almacen as espacios
from plataforma_datos.orquestacion import publicaciones_almacen as publicaciones
from plataforma_datos.orquestacion import vigilancia_almacen
from plataforma_datos.orquestacion.almacen_artefactos import recuperar_artefacto
from plataforma_datos.orquestacion.almacen_generaciones import recuperar_generacion
from plataforma_datos.orquestacion.almacen_trabajos import AlmacenTrabajos
from plataforma_datos.orquestacion.contrato_de_trabajos import exigir
from plataforma_datos.orquestacion.presupuesto_almacen import renovable


@dataclass(frozen=True)
class Alcance:
    """Control propuesto y piezas recuperadas que nunca podrán entrar en el plan de retirada."""

    control: bytes
    protegidas: frozenset[str]
    inventarios: frozenset[str] = frozenset()


class _Restauracion:
    def __init__(self, almacen: AlmacenTrabajos) -> None:
        self.almacen = almacen
        self.leidas: set[str] = set()

    def leer_control(self, clave: str, bytes_maximos: int) -> tuple[bytes, str] | None:
        respuesta = self.almacen.leer_control(clave, bytes_maximos)
        if respuesta is not None:
            exigir(renovable(clave) and clave.startswith("agrupaciones/"))
            self.leidas.add(clave)
        return respuesta

    def recuperar(self, clave: str, destino_nuevo: Path, sha256: str, bytes_maximos: int) -> None:
        self.almacen.recuperar(clave, destino_nuevo, sha256, bytes_maximos)
        if clave.startswith("blobs/"):
            fisica = espacios.fisica(clave)
            exigir(renovable(fisica) and fisica == espacios.PRODUCTOS + clave)
            self.leidas.add(fisica)

    def guardar(self, clave: str, origen: Path, sha256: str, bytes: int) -> None:
        raise ValueError("Ensayo de solo lectura.")

    def guardar_control(self, clave: str, contenido: bytes, etag_esperado: str | None) -> bool:
        raise ValueError("Ensayo de solo lectura.")


def _restaurar(lector: _Restauracion, entregas: list[dict], base: dict) -> frozenset[str]:
    generaciones = {g["sha256Manifiesto"]: g for g in [base, *(d["generacion"] for d in entregas)]}
    distribuciones = {d["artefacto"]["sha256Artefacto"]: d["artefacto"] for d in entregas}
    for sha, g in generaciones.items():
        with tempfile.TemporaryDirectory(prefix=".comprobacion-generacion-") as nombre:
            recuperar_generacion(Path(nombre) / "datos", g["revisionCodigo"], sha, lector)
            if sha == base["sha256Manifiesto"]:
                vigilancia_almacen.vigilar(Path(nombre) / "datos", g["revisionCodigo"], sha)
    for sha, d in distribuciones.items():
        with tempfile.TemporaryDirectory(prefix=".comprobacion-distribucion-") as nombre:
            recuperar_artefacto(Path(nombre) / "paquete", d["revisionCodigo"], d["huellaPaquete"], sha, lector)
    return frozenset(
        {f"generaciones/{s}.json" for s in generaciones} | {f"artefactos/{s}.json" for s in distribuciones}
    )


def comprobar(almacen: AlmacenTrabajos, control: bytes, referencia: dict, publica: str) -> Alcance:
    """Restaura por separado para acotar el espacio en disco y evitar compartir un directorio de trabajo.

    Returns:
        Tuplas comprobadas y la unión de todos los bloques necesarios, también los reutilizados.
    """
    anteriores = publicaciones.decodificar(control)
    cache: dict[tuple, publicaciones.Trabajo] = {}

    def consultar(identidad: dict) -> publicaciones.Trabajo:
        clave = tuple(sorted(identidad.items()))
        if clave not in cache:
            cache[clave] = publicaciones.leer(identidad, almacen)
        return cache[clave]

    nuevas = publicaciones.relevar(anteriores, referencia, publica, consultar)
    entregas = [consultar(nuevas[k]) for k in ("vigente", "anterior", "ultimaValidada")]
    exigir(all(t.manifiesto is not None for t in entregas))
    exigir(entregas[0].manifiesto == publica and entregas[-1].descriptor["generacion"] == referencia["ultimaValidada"])
    lector = _Restauracion(almacen)
    inventarios = _restaurar(lector, [t.descriptor for t in entregas], referencia["baseOperativa"])
    exigir(any(k.startswith(espacios.PRODUCTOS) for k in lector.leidas))
    return Alcance(publicaciones.codificar(nuevas), frozenset(lector.leidas), inventarios)
