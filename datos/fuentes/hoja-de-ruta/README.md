# Fuentes de la hoja de ruta

Las cuatro entradas fijadas permiten reconstruir comarcas y temarios sin acceso a la red. El lector comprueba las
huellas de cada archivo y registra su procedencia en `datos/manifiesto.json`.

- Los municipios proceden de [Idescat](https://www.idescat.cat/codis/?id=50&n=9&f=ssv), consulta del 21/10/2026.
- En `textos.jsonl` hay 415 referencias con el código de especialidad, organismo, URL y SHA-256 del documento.
- Las 399 entradas de `extractos.json` proceden del SEPE y del Consorci. Para las 16 fichas de FUNDAE se enlaza
  el programa oficial. Los textos de esas fichas quedan fuera del paquete.
- En `procedencia.json` se documentan la fecha de consulta, las fuentes y el alcance de esta selección.

Para comprobar el resultado sin escribir, ejecuta
`.venv/bin/python -m plataforma_datos.cursos.fuentes.hoja_de_ruta.lector todo --comprobar`.
