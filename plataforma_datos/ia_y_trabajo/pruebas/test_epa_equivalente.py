"""La equivalencia de Eurostat solo tolera metadatos globales conocidos."""

import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from plataforma_datos.comun import red
from plataforma_datos.comun.entrada_salida import guardar_json, sha256_bytes
from plataforma_datos.comun.nucleo import Descarga, HuellaIncorrecta, OriginalCambiado, ReglaDeCambio
from plataforma_datos.comun.red import conservar_o_sustituir
from plataforma_datos.ia_y_trabajo.fuentes.tich import edicion as estado
from plataforma_datos.ia_y_trabajo.fuentes.tich import epa_por_anio
from plataforma_datos.ia_y_trabajo.fuentes.tich.epa_equivalente import equivalentes
from plataforma_datos.ia_y_trabajo.pruebas.test_epa_tich import DOS


def tabla() -> dict:
    """Construye una respuesta mínima.

    Returns:
        Tabla con valores y metadatos para el ensayo.
    """
    return {
        "class": "dataset",
        "updated": "2026-10-30T11:00:00+0100",
        "id": ["geo"],
        "size": [1],
        "dimension": {"geo": {"label": "País", "category": {"index": {"ES": 0}}}},
        "value": {"0": 123.0},
        "status": {},
        "extension": {
            "id": "LFSA_EGAI2D",
            "datastructure": {"id": "LFSA_EGAI2D", "agencyId": "ESTAT", "version": "22.0"},
            "annotation": [
                {"type": x, "date": "2026-10-30T11:00:00+0100"}
                for x in (
                    "DISSEMINATION_TIMESTAMP_DATA",
                    "DISSEMINATION_TIMESTAMP_GLOBAL",
                    "DISSEMINATION_TIMESTAMP_PLANNED",
                    "UPDATE_DATA",
                )
            ]
            + [{"type": "OBS_COUNT", "title": "322014"}, {"type": "SOURCE_INSTITUTIONS", "text": "Fuente"}],
        },
    }


def bytes_json(valor: object) -> bytes:
    """Serializa los datos de prueba.

    Returns:
        Documento JSON codificado en UTF-8.
    """
    return json.dumps(valor, ensure_ascii=False).encode()


class PruebaEpaEquivalente(unittest.TestCase):
    """Comprueba la equivalencia cerrada y la conservación del original."""

    def setUp(self) -> None:
        """Prepara una respuesta y su revisión de metadatos."""
        self.antes = tabla()
        self.despues = copy.deepcopy(self.antes)
        self.despues["updated"] = "2026-12-10T23:00:00+0100"
        self.despues["extension"]["datastructure"]["version"] = "23.0"
        for anotacion in self.despues["extension"]["annotation"]:
            if "date" in anotacion:
                anotacion["date"] = "2026-12-10T23:00:00+0100"
            if anotacion["type"] == "OBS_COUNT":
                anotacion["title"] = "324125"

    def test_solo_metadatos_reconocidos_y_original_previo(self) -> None:
        """Acepta los metadatos conocidos y mantiene el original previo."""
        previo, nuevo = bytes_json(self.antes), bytes_json(self.despues)
        self.assertTrue(equivalentes(previo, nuevo))
        with tempfile.TemporaryDirectory() as nombre:
            ruta = Path(nombre) / "original.json"
            ruta.write_bytes(previo)
            recibido = Descarga(nuevo, "https://ejemplo.test/epa", "application/json")
            self.assertEqual(conservar_o_sustituir(ruta, recibido, ReglaDeCambio(equivalentes)), previo)
            self.assertEqual(ruta.read_bytes(), previo)

    def test_cambios_materiales_y_metadatos_desconocidos(self) -> None:
        """Rechaza cambios de datos, dimensiones y metadatos no autorizados."""
        variantes = []
        for campo, valor in (("value", {"0": 124.0}), ("size", [2]), ("status", {"0": "p"}), ("id", ["age"])):
            copia = copy.deepcopy(self.despues)
            copia[campo] = valor
            variantes.append(copia)
        for ruta, valor in (("label", "Otro"), ("category", {"index": {"ES": 1}})):
            copia = copy.deepcopy(self.despues)
            copia["dimension"]["geo"][ruta] = valor
            variantes.append(copia)
        copia = copy.deepcopy(self.despues)
        copia["extension"]["annotation"][-1]["text"] = "otra fuente"
        variantes.append(copia)
        copia = copy.deepcopy(self.despues)
        copia["extension"]["annotation"][0]["metodo"] = "nuevo"
        variantes.append(copia)
        copia = copy.deepcopy(self.despues)
        copia["extension"]["otro"] = "cambio"
        variantes.append(copia)
        copia = copy.deepcopy(self.despues)
        copia["value"]["0"] = True
        variantes.append(copia)
        for candidato in variantes:
            with self.subTest(candidato=candidato):
                self.assertFalse(equivalentes(bytes_json(self.antes), bytes_json(candidato)))

    def test_datos_malformados_faltantes_y_duplicados(self) -> None:
        """Rechaza documentos inválidos o con anotaciones ambiguas."""
        previo = bytes_json(self.antes)
        malos = [b'{"class":"dataset","class":"dataset"}', b"NaN", b"[]", b"{}", b"not-json"]
        copia = copy.deepcopy(self.despues)
        copia["extension"]["annotation"].append(copy.deepcopy(copia["extension"]["annotation"][0]))
        malos.append(bytes_json(copia))
        copia = copy.deepcopy(self.despues)
        copia["updated"] = "2026-12-10"
        malos.append(bytes_json(copia))
        for malo in malos:
            with self.subTest(malo=malo):
                self.assertFalse(equivalentes(previo, malo))

    def test_descarga_y_sondeo_utilizan_la_misma_guarda(self) -> None:
        """Los dos caminos conservan el original si solo cambian metadatos reconocidos."""
        for edicion in (estado.primera(), estado.valida(DOS)):
            with self.subTest(anio=edicion["anio"]), tempfile.TemporaryDirectory() as nombre:
                carpeta = Path(nombre)
                anio = edicion["anio"]
                original = carpeta / estado.nombres({**edicion, "epa_anio": anio}).epa
                previo = bytes_json(self.antes)
                original.write_bytes(previo)
                guardar_json(
                    carpeta / "procedencia.json",
                    {
                        "archivos": [
                            {
                                "archivo": original.name,
                                "sha256": sha256_bytes(previo),
                                "descargado_utc": "2026-10-30T00:00:00Z",
                            }
                        ]
                    },
                )
                with mock.patch.object(
                    red,
                    "descargar_url",
                    side_effect=lambda url: Descarga(bytes_json(self.despues), url, "application/json"),
                ) as descargar:
                    registro, usado, _sondeo = epa_por_anio.descargar(edicion, carpeta, aceptar_cambio=False)
                self.assertEqual(usado, anio)
                self.assertEqual(descargar.call_count, 1)
                self.assertEqual(original.read_bytes(), previo)
                self.assertEqual(registro["archivo"], original.name)

    def test_respuesta_y_original_con_huellas_separadas(self) -> None:
        """Se conserva la procedencia anterior y se observa la respuesta distinta."""
        for edicion in (estado.primera(), estado.valida(DOS)):
            with self.subTest(anio=edicion["anio"]), tempfile.TemporaryDirectory() as nombre:
                carpeta = Path(nombre)
                original = carpeta / estado.nombres({**edicion, "epa_anio": edicion["anio"]}).epa
                previo = bytes_json(self.antes)
                nuevo = bytes_json(self.despues)
                original.write_bytes(previo)
                guardar_json(
                    carpeta / "procedencia.json",
                    {
                        "archivos": [
                            {
                                "archivo": original.name,
                                "sha256": sha256_bytes(previo),
                                "descargado_utc": "2026-10-30T00:00:00Z",
                            }
                        ]
                    },
                )
                with (
                    mock.patch.object(
                        red,
                        "descargar_url",
                        side_effect=lambda url, respuesta=nuevo: Descarga(respuesta, url, "application/json"),
                    ),
                    mock.patch.object(red, "observar_original") as observacion_descarga,
                    mock.patch.object(epa_por_anio, "observar_original") as observacion_sondeo,
                ):
                    registro, _usado, _sondeo = epa_por_anio.descargar(edicion, carpeta, aceptar_cambio=False)
                observada = observacion_sondeo if edicion["anio"] != edicion["epa_anio"] else observacion_descarga
                observada.assert_called_once()
                _url, respuesta, conservado = observada.call_args.args
                self.assertEqual(sha256_bytes(respuesta.datos), sha256_bytes(nuevo))
                self.assertEqual(sha256_bytes(conservado), sha256_bytes(previo))
                self.assertNotEqual(sha256_bytes(respuesta.datos), sha256_bytes(conservado))
                self.assertEqual(registro["descargado_utc"], "2026-10-30T00:00:00Z")
                self.assertEqual(registro["sha256"], sha256_bytes(previo))

    def test_sin_procedencia_no_acepta_equivalencia(self) -> None:
        """Una copia local sin huella registrada no acredita equivalencia."""
        for edicion in (estado.primera(), estado.valida(DOS)):
            with self.subTest(anio=edicion["anio"]), tempfile.TemporaryDirectory() as nombre:
                carpeta = Path(nombre)
                original = carpeta / estado.nombres({**edicion, "epa_anio": edicion["anio"]}).epa
                previo = bytes_json(self.antes)
                original.write_bytes(previo)
                with (
                    mock.patch.object(
                        red,
                        "descargar_url",
                        side_effect=lambda url: Descarga(bytes_json(self.despues), url, "application/json"),
                    ),
                    self.assertRaises(OriginalCambiado),
                ):
                    epa_por_anio.descargar(edicion, carpeta, aceptar_cambio=False)
                self.assertEqual(original.read_bytes(), previo)

    def test_precision_numerica_y_recuento_incoherente(self) -> None:
        """Detecta cambios de precisión y recuentos imposibles."""
        previo = bytes_json(self.antes).replace(b"123.0", b"95.7")
        alterado = bytes_json(self.despues).replace(b"123.0", b"95.7000000000000000001")
        self.assertFalse(equivalentes(previo, alterado))
        alterado = copy.deepcopy(self.despues)
        for anotacion in alterado["extension"]["annotation"]:
            if anotacion["type"] == "OBS_COUNT":
                anotacion["title"] = "0"
        self.assertFalse(equivalentes(bytes_json(self.antes), bytes_json(alterado)))

    def test_huella_anterior_no_coincide_en_ambos_caminos(self) -> None:
        """No se consulta ni se conserva un original alterado con procedencia distinta."""
        for edicion in (estado.primera(), estado.valida(DOS)):
            with self.subTest(anio=edicion["anio"]), tempfile.TemporaryDirectory() as nombre:
                carpeta = Path(nombre)
                original = carpeta / estado.nombres({**edicion, "epa_anio": edicion["anio"]}).epa
                previo = bytes_json(self.antes)
                original.write_bytes(previo)
                guardar_json(
                    carpeta / "procedencia.json",
                    {
                        "archivos": [
                            {"archivo": original.name, "sha256": "0" * 64, "descargado_utc": "2026-10-30T00:00:00Z"}
                        ]
                    },
                )
                with mock.patch.object(red, "descargar_url") as descarga, self.assertRaises(HuellaIncorrecta):
                    epa_por_anio.descargar(edicion, carpeta, aceptar_cambio=False)
                descarga.assert_not_called()
                self.assertEqual(original.read_bytes(), previo)

    def test_rechazo_sigue_protegiendo_original(self) -> None:
        """La descarga materialmente distinta no sustituye el original."""
        previo = bytes_json(self.antes)
        self.despues["value"]["0"] = 999.0
        with tempfile.TemporaryDirectory() as nombre:
            ruta = Path(nombre) / "original.json"
            ruta.write_bytes(previo)
            recibido = Descarga(bytes_json(self.despues), "https://ejemplo.test/epa", "application/json")
            with self.assertRaises(OriginalCambiado):
                conservar_o_sustituir(ruta, recibido, ReglaDeCambio(equivalentes))
            self.assertEqual(ruta.read_bytes(), previo)


if __name__ == "__main__":
    unittest.main()
