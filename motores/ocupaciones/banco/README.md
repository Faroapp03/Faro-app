# Banco del motor de ocupaciones

Las entradas con las que se comprueba que un cambio del motor no altera lo que vive cada persona en la pantalla. Lo
mide `../herramientas/medir-casos.ts`, que simula una persona por cada grupo válido de cada frase y guarda lo que vio
y respondió en cada paso.

## Qué contiene

| Archivo | Nombre en los resultados | Frases | Qué mide | SHA-256 |
| --- | --- | --- | --- | --- |
| `casos-100.json` | `banco-100` | 100 | Descripciones realistas de la búsqueda de ocupaciones, en castellano y catalán | `18e505a24b5856e32508c1f37edadaa64cef65012fb3023f02f4a11e54c84889` |
| `casos-propios.json` | `propios-12` | 12 | Casos de regresión sacados de pruebas manuales de la pantalla | `1dc714dc655ad48c37d6aea4db06df06c0ed611816256fc0e1be77f747ce2be6` |
| `frases-2000.json` | `cobertura-2000` | 2.000 | Cobertura: 20 lotes de 100, 60 % castellano y 40 % catalán, ponderados por ocupados en Cataluña | `a2efb3d9f403d737d684d92dae0deb84b24731ada71ccfb237f7f19145690631` |

`bancos.json` da el orden en que se miden, el nombre de cada uno en los resultados y su clave de ruido. En total, 2.112
frases y 2.473 personas simuladas. Las frases se escribieron a ciegas, sin ejecutar el motor. Los tres bancos han
orientado cambios del motor: son de desarrollo y regresión, no un examen.

## Cómo se mide

Tres variantes, cada una una comparación independiente:

```sh
npm run ocupaciones:medir -- --traza --salida normal.json
npm run ocupaciones:medir -- --traza --ruido personas --salida ruido.json
npm run ocupaciones:medir -- --traza --sin-vectores --salida sin-vectores.json
```

Por omisión mide el producto que lo contiene con estos tres bancos.

## La clave de ruido

El ruido de cada persona se sortea con «clave/id#grupo», donde la clave es el campo `clave_de_ruido` del banco en
`bancos.json`. Es explícita y fija: la misma persona responde igual a la misma pregunta en cada medición, y renombrar
el archivo de un banco (con su campo `archivo` en `bancos.json`) no cambia ninguna tirada ni ningún resultado. Un banco
sin `clave_de_ruido` hace fallar la medición.

El nombre del banco en `bancos.json` no entra en el sorteo, pero sí en el campo `banco` de cada resultado. Cambiarlo
cambia la salida, y la medición queda como `"derivado"`, no comparable con la referencia.

## La referencia

Persona por persona: se ignora solo el objeto `base` (fecha, etiqueta, tiempos y huellas de lo medido) y `resultados`
tiene que ser idéntico en forma, valores y orden. La referencia de estos bancos son las huellas SHA-256 de su
`resultados` (`JSON.stringify` del arreglo):

| Variante | Huella de `resultados` | Acaban en su grupo |
| --- | --- | --- |
| sin ruido | `77cc344c907ede636c3ace82b0ce501af17473e2618d6d09371c37efdf721d7e` | 2.473 de 2.473 |
| con ruido | `b3a17b24e5ccd2c08c68fa317cc630a3d8393b709e6af6973f02194f6a7e9441` | 2.444 de 2.473 |
| sin vectores | `8b4fb88e258336f37bb04b3b6e648c26ee0e9e05d6b07d9d5bb1d8b75e61bae2` | 2.473 de 2.473 |

La huella incluye los enunciados y las opciones en castellano y catalán. Modificar el texto de una pregunta cambia la huella aunque se mantenga el número de aciertos.

## Qué es comparable

El medidor anota en `base`:

- `origen_bancos: "original"` solo si midió enteros estos tres bancos (con estas huellas, estas claves de ruido, estos
  nombres y en este orden), sin `--banco`, `--casos` ni `--limite`; si no, `"derivado"`.
- `comparable_con_la_referencia: true` solo si además midió exactamente una de las tres variantes (normal,
  `--ruido personas` o `--sin-vectores`), con `--traza` y sin más opciones que `--etiqueta`, `--salida`, `--producto` y
  `--bancos`. Cualquier otra
  (`--semilla`, `--max-pasos`, `--respuesta-estable`, `--sensibilidad-alternativas`, `--ruido persistente`,
  `--clasificador`, `--sin-clasificador`) la pone a `false`: sirve para explorar, nunca para afirmar equivalencia.

`base.huellas.sello_motor` identifica el motor medido por su sello. `true` quiere decir comparable byte a byte con la
referencia de este README.
