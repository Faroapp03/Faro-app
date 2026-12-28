"""Ensayos del relevo entre la entrega pública, la anterior y el trabajo que espera publicación."""

import unittest

from plataforma_datos.orquestacion import publicaciones_almacen as rotacion


def solicitud(n: int) -> dict:
    """Crea un identificador de prueba sin datos de una cuenta.

    Returns:
        Tupla de trabajo sintética.
    """
    return {"solicitudId": f"00000000-0000-4000-8000-{n:012d}", "revisionReserva": n, "runId": str(1000 + n)}


def generacion(n: int) -> dict:
    """Devuelve metadatos de una generación de prueba.

    Returns:
        Identificadores reproducibles.
    """
    return {"revisionCodigo": "e" * 40, "sha256Manifiesto": f"{n:064x}"}


def huella(n: int) -> str:
    """Identifica los bytes servidos por el sitio sintético.

    Returns:
        Huella formal para pruebas de selección.
    """
    return f"{100 + n:064x}"


def historial(n: int = 3) -> dict:
    """Crea dos versiones publicadas y una validada por el motor.

    Returns:
        Estado previo de la rotación.
    """
    return {
        "version": 1,
        "vigente": solicitud(n - 1),
        "anterior": solicitud(n - 2),
        "ultimaValidada": solicitud(n),
        "referencia": solicitud(n),
    }


def trabajo(n: int, *, valido: bool = True) -> rotacion.Trabajo:
    """Genera un trabajo validado o rechazado, con una base conocida.

    Returns:
        Ficha para decidir el relevo.
    """
    descriptor = {
        **solicitud(n),
        "base": generacion(n - 1),
        "ultimaValidadaAnterior": generacion(n - 1),
        "generacion": generacion(n),
        "artefacto": {"sha256Artefacto": f"{n + 50:064x}"} if valido else None,
    }
    return rotacion.Trabajo(descriptor, huella(n) if valido else None)


class PruebaPublicaciones(unittest.TestCase):
    """El estado del candidato no prueba por sí solo qué ve la gente."""

    def setUp(self) -> None:
        """Mantiene las reservas, los paquetes y sus manifiestos bajo control del ensayo."""
        self.fichas = {i: trabajo(i) for i in range(1, 6)}

    def decidir(self, n: int, visible: int, asientos: dict | None = None) -> dict:
        """Ejecuta la selección con controles sintéticos.

        Returns:
            Registro de publicaciones esperado.
        """
        ultimo = self.fichas[n]
        return rotacion.relevar(
            asientos or historial(), ultimo.referencia(), huella(visible), lambda t: self.fichas[t["revisionReserva"]]
        )

    def test_solo_avanza_al_cotejar_la_web_y_sin_saltar_la_ultima_publicada(self) -> None:
        """Una generación validada sin publicar nunca desplaza a la anterior real."""
        self.assertEqual(self.decidir(3, 2), historial())
        nueva = self.decidir(4, 4)
        self.assertEqual(
            nueva,
            {
                **historial(),
                "vigente": solicitud(4),
                "anterior": solicitud(2),
                "ultimaValidada": solicitud(4),
                "referencia": solicitud(4),
            },
        )
        self.assertEqual(self.decidir(4, 4, nueva), nueva)
        self.assertEqual(self.decidir(4, 2)["anterior"], solicitud(1))
        self.assertEqual(self.decidir(4, 3)["vigente"], solicitud(3))

    def test_rechazo_conserva_la_valida_y_no_puede_promoverse(self) -> None:
        """La base de trabajo puede cambiar aunque la web no cambie."""
        self.fichas[4] = trabajo(4, valido=False)
        self.assertEqual(self.decidir(4, 2), {**historial(), "referencia": solicitud(4)})
        with self.assertRaises(ValueError):
            self.decidir(4, 4)

    def test_retroceso_salto_y_web_desconocida_frenan_la_rotacion(self) -> None:
        """Un resultado incierto debe detener la retirada de archivos."""
        for n, web in ((2, 2), (5, 5), (3, 1), (3, 90), (4, 1)):
            with self.subTest(n=n, web=web), self.assertRaises(ValueError):
                self.decidir(n, web)
        referencia = self.fichas[3].referencia()
        for cambio in ({"bloqueoOperativo": True}, {"ultimaValidada": generacion(1)}, {"baseOperativa": generacion(1)}):
            with self.assertRaises(ValueError):
                rotacion.relevar(
                    historial(), {**referencia, **cambio}, huella(2), lambda t: self.fichas[t["revisionReserva"]]
                )

    def test_control_canonico_sin_duplicados_y_tuplas_coherentes(self) -> None:
        """Las claves repetidas o los números ambiguos no autorizan la retirada."""
        datos = rotacion.codificar(historial())
        self.assertEqual(rotacion.decodificar(datos), historial())
        for cuerpo in (
            datos + b" ",
            datos[:-1] + b',"version":1}',
            b"{}",
            b"null",
            b"[]",
            b"\xff",
            datos.replace(b'"version":1', b'"version":true'),
        ):
            with self.assertRaises(ValueError):
                rotacion.decodificar(cuerpo)
        for cambio in (
            {"vigente": solicitud(3), "anterior": solicitud(4)},
            {"version": True},
            {"otro": 0},
            {"referencia": solicitud(1)},
            {"vigente": {**solicitud(2), "runId": "x"}},
            {"vigente": solicitud(1)},
        ):
            with self.assertRaises(ValueError):
                rotacion.codificar({**historial(), **cambio})
