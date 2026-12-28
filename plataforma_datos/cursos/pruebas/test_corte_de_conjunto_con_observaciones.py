"""El corte del conjunto incluye todas las observaciones de sus fichas y del censo.

En FUNDAE, las fichas de Digitalízate pueden completar su lectura después del listado.
El corte incluye la última comprobación para que todas las observaciones del conjunto sean válidas.
"""

import unittest
from pathlib import Path
from unittest.mock import patch

from plataforma_datos.comun.nucleo import FormatoInesperado
from plataforma_datos.cursos import operacion_fuente as fuente

LISTADO = "2026-11-28T04:29:06.067069Z"
ULTIMA_FICHA = "2026-11-28T04:31:12.343112Z"
FICHA_DEL_CENSO = "2026-11-28T04:31:15.133927Z"


def _conjunto(*finales: str) -> dict:
    """Un conjunto como el de FUNDAE: un listado con recibo y observaciones con su final.

    Returns:
        El conjunto admitido sintético.
    """
    return {
        "auxiliares": {"listado": {"recibo": {"archivo": "listado.json", "sha256": "a" * 64}}},
        "observaciones_catalogo": [
            {"id": f"programa-{i}", "observacion": {"terminado_el": f}} for i, f in enumerate(finales)
        ],
    }


class CorteConObservacionesPruebas(unittest.TestCase):
    """El corte propio es el final de la última captura del conjunto, también de sus observaciones."""

    def setUp(self) -> None:
        """Los recibos terminan a las horas del 28/11; uno que no se conserva falla como un archivo ausente."""
        fines = {"listado.json": LISTADO, "ficha-107.json": FICHA_DEL_CENSO, "empresas.json": LISTADO}

        def leer(_original: Path, captura: dict) -> dict:
            archivo = captura["recibo"]["archivo"]
            if archivo not in fines:
                raise FileNotFoundError(archivo)
            return {"fin_utc": fines[archivo]}

        lector = patch.object(fuente, "leer_recibo", side_effect=leer)
        lector.start()
        self.addCleanup(lector.stop)

    def test_las_observaciones_posteriores_al_listado_mueven_el_corte(self) -> None:
        """Con fichas consultadas tras el listado, el corte es el final de la última ficha."""
        conjunto = _conjunto("2026-11-28T04:29:35.682723Z", ULTIMA_FICHA, "2026-11-28T04:28:59.000000Z")
        self.assertEqual(fuente._corte_del_conjunto(Path("originales"), conjunto), ULTIMA_FICHA)

    def test_sin_observaciones_el_corte_es_el_de_sus_capturas(self) -> None:
        """Las fuentes sin observaciones internas conservan el corte del listado."""
        self.assertEqual(fuente._corte_del_conjunto(Path("originales"), _conjunto()), LISTADO)

    def test_las_capturas_del_censo_tambien_cuentan(self) -> None:
        """Una ficha del censo posterior a la última observación lleva el corte a su final: sus altas no fallan."""
        conjunto = _conjunto(ULTIMA_FICHA)
        conjunto["censo"] = {
            "altas": [],
            "documento": {
                "empresas": {"recibo": {"archivo": "empresas.json", "sha256": "b" * 64}},
                "empresas_baja": {"recibo": None},
                "fichas": {"107": {"recibo": {"archivo": "ficha-107.json", "sha256": "c" * 64}}},
            },
        }
        self.assertEqual(fuente._corte_del_conjunto(Path("originales"), conjunto), FICHA_DEL_CENSO)

    def test_un_censo_sin_documento_no_cambia_el_corte(self) -> None:
        """Un conjunto anterior al censo, o con un censo sin documento, conserva el corte de sus capturas."""
        for censo in (None, {}, {"documento": None}, {"documento": {"fichas": None}}):
            with self.subTest(censo=censo):
                conjunto = _conjunto() if censo is None else {**_conjunto(), "censo": censo}
                self.assertEqual(fuente._corte_del_conjunto(Path("originales"), conjunto), LISTADO)

    def test_una_observacion_sin_final_se_rechaza(self) -> None:
        """Un conjunto admitido con una observación sin final no se evalúa con un corte inventado."""
        conjunto = _conjunto(ULTIMA_FICHA)
        del conjunto["observaciones_catalogo"][0]["observacion"]["terminado_el"]
        with self.assertRaises(FormatoInesperado):
            fuente._corte_del_conjunto(Path("originales"), conjunto)

    def test_un_recibo_del_censo_ausente_deja_el_conjunto_sin_corte(self) -> None:
        """Sin el recibo de una ficha del censo no se sabe su final: el conjunto ni se aparta ni sirve de referencia."""
        conjunto = _conjunto(ULTIMA_FICHA)
        conjunto["censo"] = {
            "documento": {"fichas": {"9": {"recibo": {"archivo": "perdida.json", "sha256": "d" * 64}}}}
        }
        self.assertIsNone(fuente._corte_legible(Path("originales"), conjunto))

    def test_un_final_ausente_deja_el_conjunto_sin_corte(self) -> None:
        """La observación sin final lleva a `_corte_legible` a no dar corte, igual que un recibo ilegible."""
        conjunto = _conjunto(ULTIMA_FICHA)
        del conjunto["observaciones_catalogo"][0]["observacion"]["terminado_el"]
        self.assertIsNone(fuente._corte_legible(Path("originales"), conjunto))

    def test_observaciones_que_no_son_una_lista_no_dan_corte(self) -> None:
        """Un `observaciones_catalogo` con otra forma no se interpreta: no hay corte, y no se lanza otro error."""
        for valor in ({"programa-0": {"terminado_el": ULTIMA_FICHA}}, "texto", 7, [None]):
            with self.subTest(valor=valor):
                conjunto = {**_conjunto(), "observaciones_catalogo": valor}
                self.assertIsNone(fuente._corte_legible(Path("originales"), conjunto))


if __name__ == "__main__":
    unittest.main()
