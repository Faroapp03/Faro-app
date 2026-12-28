# Observatori Dona, Empresa i Economia (ODEE) de la Cambra de Comerç de Barcelona

Generado de `fuente.json`; editar el descriptor y regenerar.

Observatori Dona, Empresa i Economia (ODEE) de la Cambra de Comerç de Barcelona (2026): exposición a la IA y personas ocupadas por sexo en Cataluña.

ID: `cambra` · tema: `ia_y_trabajo` · institución: Observatori Dona, Empresa i Economia (ODEE) de la Cambra de Comerç de Barcelona.
Lector estático: `plataforma_datos.ia_y_trabajo.fuentes.cambra.lector`. Casa de datos: `cambra`.

## Alcance

- La tabla original del estudio recoge, para cada una de las 163 ocupaciones de la CNO-11 a 3 cifras, la puntuación de exposición potencial de la OIT (media y máximo de las ocupaciones ISCO-08 de 4 cifras del grupo ISCO de 3 cifras que le corresponde), su nivel en la escala propia del estudio (cinco tramos de 0,1: nivel 1 por debajo de 0,2 … nivel 5 desde 0,5; no son los gradientes de la OIT ni las franjas de Faro) y las personas ocupadas por sexo (Cens de població i habitatges 2022). Se lee con el lector propio de .xls (hojas.py) y se comprueba que reproduce exactamente las cifras que publica el estudio: el reparto por sexo (pág. impresa 14) y la Taula 4 (pág. impresa 21).
- La Taula 13 (personas contratadas por ocupación, pág. impresa 38) no está en la tabla: sus cifras se transcriben del PDF publicado, con su página, y se comprueban con sus variaciones e índices y, en `mercado/fuentes/cataluna/lector.py`, con el Observatori.
- Uso en el informe: solo el reparto por sexo de toda Cataluña, citado con su escala y su censo (2022), como contexto colectivo: nunca ajusta la nota de una persona. Es exposición potencial, no adopción en las empresas ni pérdida de empleo. Las cifras por ocupación del informe salen del INE (Censo 2021) y del Observatori del Treball para todas las ocupaciones (`mercado/fuentes/cataluna/lector.py`), que se contrastan con la Taula 4 y la Taula 13. Depende de la validación de las clasificaciones (códigos CNO-11). Python estándar.

## Recursos y condiciones de uso

- `recurso-01` (url): Impacte de la IA generativa sobre el mercat laboral (PDF publicado: es el informe completo, aunque el archivo se llame «PORTADA»)
  Ubicación: https://www.donaempresaeconomia.org/wp-content/uploads/2026/06/ESTUDI-IMPACTE-IA_PORTADA.pdf. Licencia: Uso limitado a Faro. Se exige atribución y aviso al publicar. La tabla completa queda fuera de la distribución.
- `recurso-02` (archivo): Exposición a la IA generativa y personas ocupadas por sexo de las 163 ocupaciones de la CNO-11 a 3 cifras, Cataluña, 2022
  Ubicación: var/actualizacion/originales/cambra/iaexpo-desagregados-2022-genero.xls. Licencia: Uso limitado a Faro. Se exige atribución y aviso al publicar. La tabla completa queda fuera de la distribución.

La licencia del código está en `LICENSE`; no concede derechos sobre recursos externos.

## Canales utilizados

- `capturas` (local): El informe público y la tabla de acceso restringido se registran manualmente y se validan en una instalación autorizada.
  Recursos: recurso-01, recurso-02. Autenticación: No aplicable al lector local.
  - Cuotas y límites oficiales de servicio no acreditados por este descriptor; rigen los límites de transporte y validación del lector.
  - Este descriptor no acredita la disponibilidad remota actual; una URL conservada no acredita consulta satisfactoria ni una tarea instalada.
  - Citar al Observatori Dona, Empresa i Economia (ODEE) de la Cambra de Comerç de Barcelona como fuente de los datos.
  - Informar al ODEE de cada publicación, herramienta o proyecto que utilice los datos e indicar su enlace o referencia.

## Operación actual

Política: `manual`. Consulta red: no.
Frecuencia declarada: anual (tabla de la Cambra). Aviso de renovación: 365 días.
Originales: `cambra`.

| Conjunto | Clase | Alcance | Operación | Intervalo de consulta (días UTC) |
| --- | --- | --- | --- | --- |
| cambra | manual | copia-local | revision | no automático |

El intervalo de consulta no es la frecuencia de publicación ni acredita una tarea instalada.
Dependencias: clasificaciones.
Contratos y controles: lector.py:preparar, lector.py:validar, plataforma_datos/orquestacion/admision.py:exigir_admitido.

Retirada: Se conserva la admisión del conjunto y sus guardas actuales. Un fallo o una ausencia de captura no se convierte en retirada de entidades ni en disponibilidad confirmada.

Conservación: Originales, procedencias, preparados y validaciones conservan sus casas actuales en var/actualizacion. Esta ficha no habilita limpieza automática ni cambia fechas históricas, periodos, licencias o retención.

## Reproducción

```sh
python -m plataforma_datos.ia_y_trabajo.fuentes.cambra.lector preparar
python -m plataforma_datos.ia_y_trabajo.fuentes.cambra.lector validar
python -m plataforma_datos.contratos.fuentes --fuente cambra --tema ia_y_trabajo --comprobar
```
