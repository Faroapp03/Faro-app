# Faro

## Qué es Faro

Faro es una aplicación web de orientación laboral. Una persona describe con sus palabras a qué se dedica; Faro
identifica su ocupación en la clasificación europea ESCO y le muestra sus tareas para que elija las que hace. Para
cada tarea estima, con las referencias publicadas por la Organización Internacional del Trabajo, cuánto puede
cambiarla la inteligencia artificial, y le propone formación gratuita y vigente con la que prepararse. El recorrido
se calcula en el dispositivo con una copia verificada de los datos. El relato laboral permanece en el dispositivo
y se puede completar el recorrido sin crear una cuenta. Faro también funciona sin conexión una vez guardada esa copia.

Faro no predice si alguien perderá su empleo ni evalúa a las personas: describe cómo puede cambiar el trabajo y qué
formación ayuda a prepararse.

La [encuesta voluntaria](docs/encuesta.md) se envía por separado. El panel gestiona los cupos de los enlaces
del piloto y muestra resultados agregados tras el cierre de la ronda cuando se cumplen los umbrales de privacidad.

## Arquitectura

```text
  Dispositivo de la persona                         Alojamiento (Cloudflare)
 ┌──────────────────────────────────────┐          ┌──────────────────────────────────┐
 │ Páginas web (web/)                   │  pide    │ Worker principal                 │
 │   └─ recorrido: conversación y pasos │  web y   │   web, paquete de datos, API,    │
 │ Service worker (src/service-worker/) │  datos   │   MCP/A2A, panel y tarea diaria  │
 │   └─ copia sin conexión con huellas  │ ───────► │   (src/plataforma/cloudflare/)   │
 │ Worker dedicado (motor-local/)       │          │ Worker de Cursos (binding CURSOS)│
 │   └─ motor en el dispositivo:        │          └────────────────┬─────────────────┘
 │      ocupaciones, informe, formación │                           │ datos publicados
 └──────────────────────────────────────┘          ┌────────────────┴─────────────────┐
                                                   │ Plataforma de datos (Python)     │
                                                   │   fuentes oficiales → validación │
                                                   │   → paquete con huellas (datos/) │
                                                   └──────────────────────────────────┘
```

El navegador descarga la web y el paquete de datos, y el service worker los guarda con su huella. El recorrido
pregunta a un Worker dedicado que ejecuta en el dispositivo el mismo motor que el servidor: búsqueda de la ocupación,
informe y plan de formación. El alojamiento sirve archivos y ofrece servicios aparte (API para entidades, MCP, A2A y
panel de administración), que no intervienen en el recorrido de la persona. La plataforma de datos lee las fuentes
oficiales, las valida y produce el paquete que consumen los motores. La [arquitectura](docs/arquitectura.md) explica
cada pieza y el recorrido completo de una consulta.

## Mapa de carpetas

| Carpeta | Qué contiene | Lenguaje |
| --- | --- | --- |
| [`web/`](web/README.md) | Páginas, estilos, textos en castellano y catalán, y módulos de la interfaz. | HTML, CSS, JavaScript con JSDoc |
| [`src/`](src/README.md) | Dominio del informe, presentación, API, service worker y adaptadores a navegador, Node y Cloudflare. | TypeScript |
| [`motores/`](motores/README.md) | Motores independientes de ocupaciones (sellado) y de cursos, con sus pruebas. | TypeScript |
| [`compartido/`](compartido/README.md) | Contratos y utilidades que comparten los motores y la aplicación. | TypeScript |
| [`plataforma_datos/`](plataforma_datos/README.md) | Lectores de cada fuente, contratos, vigencia y orquestación de la actualización. | Python |
| [`datos/`](datos/README.md) | Paquete de datos generado y comprobado que leen los motores. No se edita a mano. | JSON |
| [`herramientas/`](herramientas/README.md) | Órdenes de construcción, generación, despliegue y mantenimiento. | TypeScript, Python |
| [`scripts/`](scripts/README.md) | Arnés de verificación: etapas, plazos y resumen de pruebas. | TypeScript |
| [`pruebas/`](pruebas/README.md) | Pruebas de la aplicación, la web, los servicios y su integración. | TypeScript, JavaScript |
| [`config/`](config/README.md) | Configuración declarativa y plantillas sin secretos, también las de Cloudflare. | JSON, JSONC |
| [`docs/`](docs/README.md) | Guías de arquitectura, instalación, operación, datos y contratos. | Markdown |

La instalación crea además carpetas que no están en Git: `.venv/` (entorno de Python), `node_modules/`,
`var/` (almacén privado de la actualización de datos), `.web-local/` (web construida para el servidor local) y
`dist/` (construcción para desplegar).

## Empezar

### Abrir la aplicación desde un ZIP

Para evaluar una copia autorizada, extrae el ZIP en una carpeta nueva. Abre una terminal en la carpeta que
contiene este archivo y `package.json`. Con Node.js 24 (desde 24.22.3) y npm, ejecuta las dos órdenes siguientes.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run servir
```

La instalación inicial descarga las dependencias fijadas en `package-lock.json`. Abre
[127.0.0.1:8787](http://127.0.0.1:8787/) en un navegador y mantén la terminal abierta. Para detener el servidor,
pulsa Ctrl+C. Para volver a abrir la aplicación, repite solo `npm run servir`.

La portada usa los vídeos en castellano y catalán incluidos en el ZIP. Abre la aplicación desde el servidor
local para que el navegador pueda verificar y guardar los datos del recorrido.

Esta ruta permite explorar ocupaciones, generar informes y preparar un plan de formación con los datos de
la versión entregada. Funciona sin Git, Python, cuentas de servicio, llavero ni archivos de configuración del
equipo de origen. El servidor escucha en el propio equipo y utiliza una firma temporal de prueba. El panel
privado y la recogida de encuestas quedan desactivados de forma predeterminada.

Para comprobar que se puede construir el paquete de despliegue en un entorno de evaluación autorizado, ejecuta
`npm run firmas:prueba -- npm run construir` desde la misma carpeta. El resultado en `dist/` es de prueba.
La publicación en un dominio y las actualizaciones diarias requieren la instalación del operador, permisos
propios y firma de producción. Consulta [despliegue](docs/despliegue.md) y
[actualización remota](docs/actualizacion-remota.md). El ZIP contiene una instantánea del catálogo.
La fecha de los datos publicados puede avanzar con independencia de la versión del código.

La [firma de la web publicada](docs/firmas.md) permite comprobar el manifiesto y las huellas de los archivos
que enumera. El ZIP de código fuente y el historial de Git quedan fuera de esa firma.

Para obtener otra copia autorizada usa el ZIP de la etiqueta de versión o exporta los archivos de ese commit.
Al exportar una etiqueta con `git archive`, Git completa `REVISION` con el identificador de origen. Si la copia
carece de ese identificador, consulta la [guía de construcción](docs/construccion-web.md).
Evita comprimir una carpeta ya utilizada. Puede contener configuraciones privadas, datos del panel y claves
locales. Los apartados siguientes explican la instalación para el mantenimiento y las pruebas completas.

### Requisitos

- Node `>=24.22.3 <25` (`package.json`, campo `engines`; lo exige también `scripts/verificar.ts`).
- Python 3.12.15 (`.python-version`), con SQLite 3.54.1 o posterior y FTS5.
- macOS ARM64 o Linux x86_64 para el mantenimiento de los datos.

La [preparación en detalle](docs/operacion-local.md#preparar-la-instalación-en-detalle) explica cada requisito y cómo
preparar en macOS un Python con el SQLite necesario.

### Instalar

Desde la carpeta del producto, en este orden:

```sh
export npm_config_update_notifier=false
NODE_OPTIONS="--require=./herramientas/red/identidad-http.cjs" npm ci --ignore-scripts --no-audit --no-fund --update-notifier=false
python3.12 -m plataforma_datos.orquestacion.preparar_dependencias "$PWD"
env -i PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}" LANG=C.UTF-8 \
  ${PLAYWRIGHT_BROWSERS_PATH+"PLAYWRIGHT_BROWSERS_PATH=$PLAYWRIGHT_BROWSERS_PATH"} \
  node --require "$PWD/herramientas/red/identidad-http.cjs" \
  "$PWD/node_modules/playwright-core/cli.js" install chromium firefox webkit
```

La primera línea evita una consulta de red de npm que no hace falta. La segunda instala las dependencias de Node
fijadas en `package-lock.json`. La tercera crea `.venv/` con las dependencias de Python comprobadas por huella. La
última instala los navegadores que usan las pruebas de navegador.

### Base ESCO para la verificación

Las pruebas de integración de ESCO utilizan una base local adicional. La aplicación ya incluye sus datos de
ocupaciones. Si la entrega incluye el archivo de verificación, puedes instalar la base sin consultar GitHub.
Indica la ruta del ZIP de ESCO sin extraerlo.

```sh
.venv/bin/python -m plataforma_datos.orquestacion.base_esco_ci --archivo "../verificacion/esco.zip"
```

El instalador exige la huella de esta versión y verifica el contenido antes de instalarlo. Si el activo está
publicado en GitHub también puedes obtenerlo desde el repositorio de distribución.

```sh
GITHUB_REPOSITORY=PROPIETARIO/REPOSITORIO \
  .venv/bin/python -m plataforma_datos.orquestacion.base_esco_ci
```

La descarga pública no necesita un token. Sustituye `PROPIETARIO/REPOSITORIO` por el repositorio público que
distribuye Faro. Ese repositorio debe incluir el activo ESCO de la versión `datos-verificacion`. El instalador verifica
la huella del archivo, la base y el origen de la captura antes de instalar. Para una distribución privada autorizada,
configura `TOKEN_LECTURA` sin publicarlo.

También puede prepararse desde la captura ESCO 1.2.1 comprobada, como explica la
[operación local](docs/operacion-local.md#base-esco-en-la-integración-continua-y-en-la-verificación). SQLite puede
generar bytes distintos según su versión. Si la huella de la base generada no coincide, usa la base de la distribución
verificada.

### Tabla del ODEE de la Cambra de Comerç de Barcelona

El paquete solo lleva la parte pública del estudio del Observatori Dona, Empresa i Economia (ODEE) de la
Cambra de Comerç de Barcelona
(`datos/exposicion-cambra.json`): el nivel de exposición agregado de cada ocupación, que es lo que cubre su permiso, y
con eso arrancan el motor, los tipos y la web. La tabla completa (`datos/cambra.json`) no está en Git: solo la
necesitan las pruebas de los cálculos del estudio. Una instalación autorizada la pide a Equipo Faro o la recupera del
almacén privado, y la comprueba con la huella que fija `datos/manifiesto.json`:

```sh
.venv/bin/python -m plataforma_datos.ia_y_trabajo.fuentes.cambra.tabla_privada recuperar
```

La orden necesita los tres secretos del [almacén](docs/almacenamiento-datos.md) en el entorno. El
[paquete de datos](datos/README.md#exposicion-cambrajson) explica qué contiene y en qué condiciones se usa.

### Servir en local

| Orden | Qué hace |
| --- | --- |
| `npm run servir` | Construye la web local en `.web-local/` si falta o sus fuentes han cambiado, y la sirve con la API en `http://127.0.0.1:8787`. |
| `npm run firmas:prueba -- npm run web:preparar` | Construye la web local con una firma temporal de prueba sin arrancar el servidor. |

El servidor solo comprueba las fuentes al arrancar: tras editar, hay que pararlo y lanzarlo de nuevo. La
[operación local](docs/operacion-local.md) explica el puerto, los perfiles y la configuración.

### Probar

| Orden | Qué hace |
| --- | --- |
| `node --import=./pruebas/ayudas/sin-red.ts --test <archivo de prueba>` | Ejecuta una prueba suelta sin acceso a la red. |
| `npm run probar:ocupaciones`, `npm run probar:cursos` | Ejecutan las pruebas de un motor. |
| `npm run tipos`, `npm run estilo` | Comprueban los tipos (TypeScript y JSDoc) y el estilo (Biome). |
| `npm test` | Ejecuta la base ESCO y las baterías de pruebas de Node, navegador y Python, sin los controles de código. |
| `npm run verificar` | La verificación completa: base ESCO, controles de código y generados, construcción local y todas las pruebas. |
| `npm run probar:navegadores` | Recorre la web construida en Chromium, Firefox y WebKit; va aparte de la verificación. |

La verificación completa tarda unos veinte minutos en un Mac reciente y cerca de una hora en la integración continua.
Sus plazos máximos son 18 min para la batería de unidad de Node y 12 min para la de navegador, medidos en la integración
continua con un margen del 20 % (`scripts/plazos-de-las-suites.ts`), y 75 min para la de Python (`scripts/verificar.ts`); la integración continua (`.github/workflows/calidad.yml`) le da un tope de 192 minutos.
La integración continua se ejecuta con cada empuje y cancela la ejecución anterior de la misma rama; comprueba
tipos, estilo y juntas antes de preparar los navegadores, para que un fallo rápido se vea en pocos minutos.
Las omisiones admitidas, archivo por archivo, están en el [arnés de verificación](scripts/README.md).

### Construir y desplegar

| Orden | Qué hace |
| --- | --- |
| `npm run firmas:prueba -- npm run construir` | Genera `dist/` con una firma de prueba, sin secretos ni despliegue. |
| `npm run cloudflare:comprobar` | Comprueba la construcción y su aislamiento para Cloudflare. |
| `npm run probar:motor-empaquetado -- "$PWD/dist"` | Compara el motor empaquetado con el de las fuentes sobre esa construcción. |
| `npm run cloudflare:artefacto` | Exporta o comprueba el artefacto de una construcción. |
| `npm run cloudflare:desplegar` | Publica una construcción admitida en un entorno de Cloudflare. |

Sin `--destino-cloudflare`, `npm run construir` produce la variante privada de ensayo. La
[guía de despliegue](docs/despliegue.md) describe la variante oficial, la publicación y la activación del
mantenimiento; la [guía de construcción](docs/construccion-web.md), qué contiene la web construida.

### Actualizar los datos

| Orden | Qué hace |
| --- | --- |
| `npm run datos:estado` | Muestra el estado de los datos de mantenimiento. |
| `npm run datos:catalogo` | Muestra el inventario de los conjuntos de datos. |
| `npm run datos:actualizar` | Lee las fuentes, valida y prepara una actualización del paquete. |
| `npm run datos:exportar` | Exporta el paquete de `datos/` con su manifiesto de huellas. |

En producción, la actualización se programa cada día desde el Worker principal y la ejecuta un workflow de GitHub
([actualización remota](docs/actualizacion-remota.md)). Las órdenes de cada etapa y sus entradas están en la
[cadena de datos](plataforma_datos/orquestacion/README.md).

## Por dónde seguir leyendo

1. [Arquitectura](docs/arquitectura.md): principios, piezas, recorrido de una consulta y de un dato, y glosario.
2. [Índice de la documentación](docs/README.md): las guías agrupadas por tema, con su orden de lectura.
3. [Motores](motores/README.md) y [código de la aplicación](src/README.md): por dónde empezar a leer el código.
4. [Plataforma de datos](plataforma_datos/README.md) y [paquete de datos](datos/README.md): de dónde sale cada cifra.

## Licencia y créditos

**© 2026 Equipo Faro. Todos los derechos reservados.** El código es público para consulta y auditoría.
Para copiarlo, reproducirlo, reutilizarlo, distribuirlo o desplegar otra instancia de Faro se requiere
autorización previa y por escrito del titular, con las salvedades de la legislación aplicable y de los
[términos de GitHub](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#5-license-grant-to-other-users).
Puedes utilizar la [aplicación publicada](https://faroapp.org/). Consulta las condiciones en [LICENSE](LICENSE).

Los datos y materiales de terceros conservan sus propias licencias, citas y atribuciones, reunidas en los
[avisos de terceros](AVISOS-DE-TERCEROS.md). El repositorio excluye la tabla completa del Observatori Dona,
Empresa i Economia (ODEE) de la Cambra de Comerç de Barcelona. El permiso para mostrar en Faro el nivel de
exposición agregado de su estudio no autoriza a terceros a reutilizarlo.

Cómo comunicar una vulnerabilidad se explica en
[SECURITY.md](SECURITY.md), y la versión y sus cambios, en el [registro de cambios](CHANGELOG.md).
