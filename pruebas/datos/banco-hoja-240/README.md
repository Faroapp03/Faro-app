# Perfiles sintéticos para probar la hoja de ruta

Esta muestra aporta cuatro anclajes al [banco de necesidades](../banco-necesidades/README.md).
La prueba de integridad compara la huella de `personas.json` con la de la fuente `banco-240` registrada en
[`procedencia.json`](../banco-necesidades/procedencia.json). También comprueba que detecta una copia alterada.

## Contenido

- `personas.json`: 240 personas sintéticas, 2 por cada una de 120 ocupaciones. Cada persona tiene su ocupación (ESCO e
  ISCO-08), su situación laboral, el sector de su empresa, su provincia, cómo prefiere formarse, para qué, su nivel,
  sus horas y la posición de la tarea que quiere mejorar.

## Procedencia

- Las personas son sintéticas. Se sortearon con semilla fija (20261021) a partir de proporciones de diseño, y la
  muestra de 240 se estratificó por gran grupo, situación, modalidad, para qué y horas. Ninguna es una persona real.
  Solo tienen valores de listas cerradas, sin nombres ni texto libre.
- La comarca no está en el banco. Se supone la de la capital de su provincia (Barcelonès, Gironès, Segrià o
  Tarragonès), y solo para quien no quiere formarse solo a distancia.
- La muestra corresponde al 21 de octubre de 2026 y no contiene datos de participantes en pruebas de usuario.
