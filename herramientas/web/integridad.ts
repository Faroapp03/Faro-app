import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { EXTENSIONES } from '../../src/plataforma/extensiones.ts';
import { LECTOR_PUBLICADO } from './catalogo-cursos.ts';
import type { ContextoWeb } from './contexto.ts';
import { carpetasDelPaquete } from './empaquetado/zonas.ts';
import { aperturas, type Etiqueta, etiquetasDe, sinComentariosHtml } from './etiquetas.ts';
import { bytesDeLaWeb, modulosQueCarga } from './grafo-de-paginas.ts';
import { esClasicoDeLaCabecera, esGuionConHuella } from './guiones-con-huella.ts';
import { huellaCsp, textoDelMapa } from './huellas-de-los-mapas.ts';
import { huellaSri, huellasDelMotorEnLasPaginas, MOTOR_EN_LAS_PAGINAS } from './integridad-motor.ts';
import { leer } from './publicados.ts';

export { huellaCsp, huellasDeLosMapas, textoDelMapa } from './huellas-de-los-mapas.ts';
export { huellaSri, huellasDelMotorEnLasPaginas, MOTOR_EN_LAS_PAGINAS } from './integridad-motor.ts';

const MAPA = /<script type="importmap">([\s\S]*?)<\/script>/;
const PAGINA_ADMINISTRATIVA = 'administracion/index.html';
const ETIQUETA_DE_GUION = /<(script|link)\b([^>]*)>/g;

export function carpetasDeModulos(publicados: readonly string[]): string[] {
  return [
    'scripts/',
    'idiomas/',
    'terceros/',
    ...carpetasDelPaquete(publicados),
    ...EXTENSIONES.flatMap(({ excepcionesCsp }) => excepcionesCsp.carpetasDeJavaScript),
  ];
}

export function modulosDeLaWeb(publicados: readonly string[]): string[] {
  const carpetas = carpetasDeModulos(publicados);
  return publicados
    .filter(
      (archivo) =>
        archivo === LECTOR_PUBLICADO.slice('web/'.length) ||
        (carpetas.some((carpeta) => archivo.startsWith(carpeta)) &&
          archivo.endsWith('.js') &&
          !esGuionConHuella(archivo)),
    )
    .sort();
}

function huellaDe(archivo: string, contexto: ContextoWeb): string {
  const bytes = bytesDeLaWeb(archivo, contexto);
  return bytes ? huellaSri(bytes) : '';
}

function motorQueCarga(modulos: readonly string[], contexto: ContextoWeb): string[] {
  const textos = modulos.map((modulo) => new TextDecoder().decode(bytesDeLaWeb(modulo, contexto) ?? new Uint8Array()));
  return MOTOR_EN_LAS_PAGINAS.filter((entrada) => textos.some((texto) => texto.includes(entrada)));
}

export function mapaEsperado(
  publicados: readonly string[],
  motor: Readonly<Record<string, string>> | undefined,
  contexto: ContextoWeb,
  pagina = 'index.html',
): Record<string, string> {
  const modulos = modulosQueCarga(pagina, contexto);
  const deLaWeb = new Set(modulosDeLaWeb(publicados));
  const web = modulos
    .filter((archivo) => deLaWeb.has(archivo))
    .map((archivo): [string, string] => [archivo, huellaDe(archivo, contexto)]);
  const delMotor = motor ?? huellasDelMotorEnLasPaginas(contexto, motorQueCarga(modulos, contexto));
  const entradas = [...web, ...Object.entries(delMotor)].sort(([a = ''], [b = '']) => (a < b ? -1 : 1));
  return Object.fromEntries(
    entradas.map(([archivo, huella]) => {
      const relativa = posix.relative(posix.dirname(pagina), archivo);
      return [relativa.startsWith('.') ? relativa : `./${relativa}`, huella];
    }),
  );
}

export function comprobarPaquetePublicado(contexto: ContextoWeb): string[] {
  const paquete = contexto.paqueteNavegador;
  if (!paquete) {
    return [];
  }
  return [...paquete].flatMap(([archivo, esperado]) => {
    const ruta = join(contexto.web, archivo);
    if (!existsSync(ruta)) {
      return [`${archivo}: falta el archivo del paquete`];
    }
    return Buffer.compare(readFileSync(ruta), esperado) === 0 ? [] : [`${archivo}: no es el archivo del paquete`];
  });
}

function guionDe({ nombre, atributos }: Etiqueta): string | null {
  if (nombre === 'script') {
    return atributos.get('src') ?? null;
  }
  if (nombre === 'link' && atributos.get('rel') === 'modulepreload') {
    return atributos.get('href') ?? null;
  }
  return null;
}

function rutaDesdePagina(pagina: string, ruta: string): string {
  const base = new URL(pagina, 'https://faro.invalid/');
  return decodeURIComponent(new URL(ruta, base).pathname.slice(1));
}

function problemasDeEtiquetas(pagina: string, html: string, contexto: ContextoWeb): string[] {
  const problemas: string[] = [];
  for (const etiqueta of aperturas(etiquetasDe(html))) {
    const guion = guionDe(etiqueta);
    if (!guion) {
      continue;
    }
    const ruta = rutaDesdePagina(pagina, guion);
    const huella = huellaDe(ruta, contexto);
    if (!huella || etiqueta.atributos.get('integrity') !== huella) {
      problemas.push(`${pagina}: ${guion} sin su huella`);
    }
    if (esClasicoDeLaCabecera(ruta) && etiqueta.atributos.get('crossorigin') !== 'anonymous') {
      problemas.push(`${pagina}: ${guion} sin crossorigin="anonymous" (sin él no cuenta su huella)`);
    }
  }
  return problemas;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

function problemasDeAlias(pagina: string, mapa: unknown): string[] {
  if (!esObjeto(mapa)) {
    return [];
  }
  return ['imports', 'scopes']
    .filter((campo) => Object.hasOwn(mapa, campo) && (!esObjeto(mapa[campo]) || Object.keys(mapa[campo]).length > 0))
    .map((campo) => `${pagina}: aliases de ${campo} no admitidos por este constructor`);
}

function problemasDelMapa(pagina: string, html: string, esperado: string): string[] {
  const mapas = aperturas(etiquetasDe(html), 'script').filter(({ atributos }) => atributos.get('type') === 'importmap');
  if (mapas.length > 1) {
    return [`${pagina}: debe haber un único mapa de módulos`];
  }
  const texto = textoDelMapa(html);
  if (texto === null) {
    return [`${pagina}: sin mapa de módulos`];
  }
  const problemas: string[] = [];
  const primerGuion = html.search(/<script\b(?! type="importmap")|<link\b[^>]*rel="modulepreload"/);
  if (primerGuion !== -1 && primerGuion < html.indexOf('<script type="importmap">')) {
    problemas.push(`${pagina}: el mapa de módulos va detrás de un guion`);
  }
  let integridad: unknown;
  try {
    integridad = JSON.parse(texto);
  } catch {
    return [`${pagina}: el mapa de módulos no es JSON`];
  }
  problemas.push(...problemasDeAlias(pagina, integridad));
  if (!esObjeto(integridad) || JSON.stringify(integridad.integrity) !== esperado) {
    problemas.push(`${pagina}: el mapa de módulos no tiene las huellas de hoy`);
  }
  return problemas;
}

export function comprobarSalida(
  publicados: readonly string[],
  paginas: ReadonlyMap<string, string>,
  huellaEnLaCsp: string,
  contexto: ContextoWeb,
): string[] {
  const visibles = new Map([...paginas].map(([pagina, html]) => [pagina, sinComentariosHtml(html)]));
  const problemas = [...visibles].flatMap(([pagina, html]) => [
    ...problemasDeEtiquetas(pagina, html, contexto),
    ...problemasDelMapaDePagina(pagina, html, JSON.stringify(mapaEsperado(publicados, undefined, contexto, pagina))),
  ]);
  problemas.push(...comprobarPaquetePublicado(contexto));
  const huellas = new Set(
    [...visibles]
      .filter(([pagina]) => pagina !== PAGINA_ADMINISTRATIVA)
      .map(([, html]) => textoDelMapa(html))
      .filter((texto) => texto !== null)
      .map(huellaCsp),
  );
  const admitidas = new Set(huellaEnLaCsp.split(' '));
  const paginasPublicadas = publicados.filter((ruta) => ruta.endsWith('.html') && ruta !== PAGINA_ADMINISTRATIVA);
  const conjuntoCompleto = paginasPublicadas.length > 0 && paginasPublicadas.every((ruta) => visibles.has(ruta));
  if (
    [...huellas].some((huella) => !admitidas.has(huella)) ||
    (conjuntoCompleto && (admitidas.size !== huellas.size || huellaEnLaCsp.split(' ').length !== huellas.size))
  ) {
    problemas.push(
      'La huella del mapa de módulos en la CSP no es la de las páginas (corrígelo con npm run web:preparar)',
    );
  }
  return problemas;
}

export function problemasDeLaFuente(pagina: string, html: string): string[] {
  const visible = sinComentariosHtml(html);
  const problemas = textoDelMapa(visible) === null ? [] : [`${pagina}: la fuente no lleva mapa de módulos`];
  for (const etiqueta of aperturas(etiquetasDe(visible))) {
    const guion = guionDe(etiqueta);
    if (guion && (etiqueta.atributos.has('integrity') || etiqueta.atributos.has('crossorigin'))) {
      problemas.push(`${pagina}: ${guion} no lleva integrity ni crossorigin en la fuente`);
    }
  }
  return problemas;
}

export function paginaConstruida(
  pagina: string,
  fuente: string,
  publicados: readonly string[],
  contexto: ContextoWeb,
): string {
  return pagina === PAGINA_ADMINISTRATIVA
    ? fuente.replaceAll(ETIQUETA_DE_GUION, (etiqueta, nombre: string, atributos: string) =>
        conHuella(etiqueta, nombre, atributos, { contexto, pagina }),
      )
    : paginaConHuellas(fuente, publicados, contexto, pagina);
}

export function comprobarIntegridad(
  publicados: readonly string[],
  paginas: ReadonlyMap<string, string>,
  huellaEnLaCsp: string,
  contexto: ContextoWeb,
): string[] {
  return comprobarSalida(publicados, paginas, huellaEnLaCsp, contexto);
}

function problemasDelMapaDePagina(pagina: string, html: string, esperado: string): string[] {
  if (pagina === PAGINA_ADMINISTRATIVA) {
    return textoDelMapa(html) === null ? [] : [`${pagina}: no debe cargar el mapa público de módulos`];
  }
  return problemasDelMapa(pagina, html, esperado);
}

function mapaEnLinea(publicados: readonly string[], contexto: ContextoWeb, pagina = 'index.html'): string {
  const json = JSON.stringify({ integrity: mapaEsperado(publicados, undefined, contexto, pagina) }, null, 2).replaceAll(
    '\n',
    '\n    ',
  );
  return `<script type="importmap">\n    ${json}\n    </script>`;
}

function conHuella(
  etiqueta: string,
  nombre: string,
  atributos: string,
  destino: { contexto: ContextoWeb; pagina: string },
): string {
  const { contexto, pagina } = destino;
  const [guion] = etiquetasDe(etiqueta).map(guionDe);
  if (!guion) {
    return etiqueta;
  }
  const limpios = atributos.replaceAll(/\s+(?:integrity|crossorigin)(?:="[^"]*")?/g, '').replace(/\s*\/$/, '');
  const ruta = rutaDesdePagina(pagina, guion);
  const cors = esClasicoDeLaCabecera(ruta) ? ' crossorigin="anonymous"' : '';
  const cierre = nombre === 'link' ? ' /' : '';
  return `<${nombre}${limpios} integrity="${huellaDe(ruta, contexto)}"${cors}${cierre}>`;
}

export function paginaConHuellas(
  html: string,
  publicados: readonly string[],
  contexto: ContextoWeb,
  pagina = 'index.html',
): string {
  const conEtiquetas = html.replaceAll(ETIQUETA_DE_GUION, (etiqueta, nombre: string, atributos: string) =>
    conHuella(etiqueta, nombre, atributos, { contexto, pagina }),
  );
  const mapa = mapaEnLinea(publicados, contexto, pagina);
  if (MAPA.test(conEtiquetas)) {
    return conEtiquetas.replace(MAPA, () => mapa);
  }
  if (/<script\b/.test(conEtiquetas)) {
    return conEtiquetas.replace(/<script\b/, () => `${mapa}\n    <script`);
  }
  if (/<\/head>/.test(conEtiquetas)) {
    return conEtiquetas.replace(/<\/head>/, () => `${mapa}\n  </head>`);
  }
  throw new Error(`${pagina}: no hay cabecera para el mapa de módulos`);
}

export function corregirIntegridad(publicados: readonly string[], contexto: ContextoWeb): string {
  const { web } = contexto;
  const paginas = publicados.filter((archivo) => archivo.endsWith('.html'));
  if (paginas.length === 0) {
    throw new Error('No hay páginas para generar el mapa de módulos');
  }
  const construidas = new Map(
    paginas.map((pagina) => [pagina, paginaConstruida(pagina, leer(pagina, web), publicados, contexto)] as const),
  );
  for (const [pagina, contenido] of construidas) {
    writeFileSync(join(web, pagina), contenido);
  }
  const huella = [
    ...new Set(
      paginas
        .filter((pagina) => pagina !== PAGINA_ADMINISTRATIVA)
        .map((pagina) => huellaCsp(textoDelMapa(construidas.get(pagina) ?? '') ?? '')),
    ),
  ]
    .sort()
    .join(' ');
  return huella;
}
