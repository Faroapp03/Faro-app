"""Solo las piezas de catálogo direccionadas por contenido tienen una cota independiente."""

import hashlib
import unittest
from unittest.mock import patch

from plataforma_datos.cursos.trozos_catalogo import MAX_TROZO
from plataforma_datos.orquestacion import capacidad_generacion as capacidad
from plataforma_datos.orquestacion import generacion_operativa as generacion
from plataforma_datos.orquestacion.archivos_de_generacion import MAX_ARCHIVOS, GeneracionInvalida


def _trozo(numero: int, tamano: int = 1024) -> dict:
    huella = hashlib.sha256(str(numero).encode()).hexdigest()
    return {"ruta": capacidad.TROZOS + huella + ".trozo", "bytes": tamano, "sha256": huella}


class PruebaCapacidad(unittest.TestCase):
    """Pruebas con inventarios sintéticos sin crear un árbol de cien mil archivos."""

    def test_el_tope_normal_se_conserva_y_solo_separan_los_trozos_del_catalogo(self) -> None:
        """El primer trozo por encima del máximo no expande el espacio de nombres generales."""
        normales = {f"datos/{i}.json" for i in range(MAX_ARCHIVOS)}
        pieza = _trozo(1)["ruta"]
        self.assertTrue(capacidad.encaja(normales | {pieza}, MAX_ARCHIVOS))
        for disfraz in (
            pieza[:-1],
            pieza.replace("trozos/", "trozos/otro/"),
            pieza.replace("validados", "ajeno"),
            pieza.upper(),
        ):
            with self.subTest(disfraz=disfraz):
                self.assertFalse(capacidad.encaja(normales | {disfraz}, MAX_ARCHIVOS))
        self.assertFalse(capacidad.encaja({_trozo(i)["ruta"] for i in range(3)}, 2))

    def test_contenido_incompatible_tamano_excesivo_o_acumulacion(self) -> None:
        """Ni copiar el nombre ni fraccionar el exceso permiten pasar de la cota de bytes."""
        capacidad.comprobar([_trozo(0, MAX_TROZO)], 1)
        for registros in (
            [{**_trozo(0), "sha256": "e" * 64}],
            [_trozo(1, 0)],
            [_trozo(2, MAX_TROZO + 1)],
            [_trozo(3), _trozo(4)],
            [{"ruta": "datos/a"}, {"ruta": "datos/b"}],
        ):
            with self.subTest(registros=registros), self.assertRaises(GeneracionInvalida):
                capacidad.comprobar(registros, 1)
        with patch.object(capacidad, "MAX_BYTES_TROZOS", 2047), self.assertRaises(GeneracionInvalida):
            capacidad.comprobar([_trozo(4), _trozo(5)], 2)

    def test_la_restauracion_repite_el_control_antes_de_descargar_el_contenido(self) -> None:
        """La validación de la generación no delega la cota en la máquina que exportó."""
        primero = {"ruta": "datos/manifiesto.json", "bytes": 12, "sha256": "0" * 64}
        inventario = {
            "archivos": [primero, _trozo(0)],
            "manifiestoPaqueteSha256": primero["sha256"],
            "bytesTotales": 1036,
            "estadoSha256": None,
        }
        with patch.object(generacion, "MAX_ARCHIVOS", 1):
            generacion._comprobar_inventario(inventario)
            inventario["archivos"][1]["sha256"] = "f" * 64
            with self.assertRaises(GeneracionInvalida):
                generacion._comprobar_inventario(inventario)
