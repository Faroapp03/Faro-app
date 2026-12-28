import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { type Node as NodoAcorn, parse } from 'acorn';
import { build, type Plugin, transform } from 'esbuild';
import { javascriptPublicado } from '../recursos-publicados.ts';
import { MODULO_DE_LA_POLITICA, moduloDeLaPolitica } from './politica-del-servicio.ts';

export interface Generado {
  readonly plantilla: string;
  readonly valores: Readonly<Record<string, unknown>>;
}

export class ServicioNoConstruible extends Error {}

export const NOMBRES_DEL_AMBITO_GLOBAL: ReadonlySet<string> = new Set([
  'globalThis',
  'Infinity',
  'NaN',
  'undefined',
  'eval',
  'addEventListener',
  'removeEventListener',
  'dispatchEvent',
  'self',
  'location',
  'navigator',
  'importScripts',
  'fonts',
  'onerror',
  'onlanguagechange',
  'onoffline',
  'ononline',
  'onrejectionhandled',
  'onunhandledrejection',
  'origin',
  'isSecureContext',
  'crossOriginIsolated',
  'reportError',
  'btoa',
  'atob',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'queueMicrotask',
  'createImageBitmap',
  'structuredClone',
  'fetch',
  'caches',
  'indexedDB',
  'crypto',
  'performance',
  'scheduler',
  'trustedTypes',
  'clients',
  'registration',
  'serviceWorker',
  'cookieStore',
  'skipWaiting',
  'oninstall',
  'onactivate',
  'onfetch',
  'onmessage',
  'onmessageerror',
  'onnotificationclick',
  'onnotificationclose',
  'onpush',
  'onpushsubscriptionchange',
  'onsync',
  'onperiodicsync',
  'onbackgroundfetchsuccess',
  'onbackgroundfetchfail',
  'onbackgroundfetchabort',
  'onbackgroundfetchclick',
  'oncanmakepayment',
  'onpaymentrequest',
  'oncontentdelete',
  'oncookiechange',
  'Request',
  'Response',
  'Headers',
  'URL',
  'Cache',
  'CacheStorage',
  'Clients',
  'Client',
  'WindowClient',
  'ExtendableEvent',
  'ExtendableMessageEvent',
  'FetchEvent',
  'Event',
  'EventTarget',
  'AbortController',
  'AbortSignal',
  'Blob',
  'TextEncoder',
  'TextDecoder',
  'Promise',
  'Error',
  'TypeError',
  'Map',
  'Set',
  'Object',
  'Array',
  'JSON',
]);

const OPCIONES = Object.freeze({
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'esnext',
  minify: false,
  treeShaking: false,
  sourcemap: false,
  metafile: true,
  write: false,
  charset: 'utf8',
  legalComments: 'none',
  logLevel: 'silent',
} as const);

type Nodo = NodoAcorn & Record<string, unknown>;

function esNodo(valor: unknown): valor is Nodo {
  return typeof valor === 'object' && valor !== null && typeof (valor as { type?: unknown }).type === 'string';
}

function hijosDe(nodo: Nodo): Nodo[] {
  return Object.values(nodo)
    .flatMap((valor: unknown) => (Array.isArray(valor) ? valor : [valor]))
    .filter(esNodo);
}

function* nodos(raiz: Nodo): Generator<Nodo> {
  const pendientes: Nodo[] = [raiz];
  for (let nodo = pendientes.pop(); nodo; nodo = pendientes.pop()) {
    yield nodo;
    pendientes.push(...hijosDe(nodo).reverse());
  }
}

function ligados(patron: Nodo): string[] {
  switch (patron.type) {
    case 'Identifier':
      return [patron.name as string];
    case 'ObjectPattern':
      return (patron.properties as Nodo[]).flatMap((propiedad) =>
        ligados((propiedad.type === 'RestElement' ? propiedad.argument : propiedad.value) as Nodo),
      );
    case 'ArrayPattern':
      return (patron.elements as (Nodo | null)[]).flatMap((elemento) => (elemento ? ligados(elemento) : []));
    case 'RestElement':
      return ligados(patron.argument as Nodo);
    case 'AssignmentPattern':
      return ligados(patron.left as Nodo);
    default:
      return [];
  }
}

export interface DeclaracionDeNivelSuperior {
  readonly nombre: string;
  readonly forma: 'var' | 'let' | 'const' | 'function' | 'class';
}

function declaracion(sentencia: Nodo): DeclaracionDeNivelSuperior[] {
  const propia =
    sentencia.type.startsWith('Export') && esNodo(sentencia.declaration) ? sentencia.declaration : sentencia;
  if (propia.type === 'VariableDeclaration') {
    const forma = propia.kind as 'var' | 'let' | 'const';
    return (propia.declarations as Nodo[]).flatMap((d) => ligados(d.id as Nodo).map((nombre) => ({ nombre, forma })));
  }
  if ((propia.type === 'FunctionDeclaration' || propia.type === 'ClassDeclaration') && esNodo(propia.id)) {
    return [{ nombre: propia.id.name as string, forma: propia.type === 'FunctionDeclaration' ? 'function' : 'class' }];
  }
  return [];
}

export function declaracionesDeNivelSuperior(texto: string, tipo: 'script' | 'module'): DeclaracionDeNivelSuperior[] {
  const programa = parse(texto, { ecmaVersion: 'latest', sourceType: tipo }) as unknown as { body: Nodo[] };
  return programa.body.flatMap(declaracion);
}

function exportacionesDeLaPlantilla(texto: string): string[] {
  const programa = parse(texto, { ecmaVersion: 'latest', sourceType: 'module' }) as unknown as { body: Nodo[] };
  return programa.body.flatMap((sentencia) => {
    if (sentencia.type !== 'ExportNamedDeclaration' || !esNodo(sentencia.declaration)) {
      throw new ServicioNoConstruible('La plantilla de lo generado solo admite exportaciones con declaración');
    }
    return declaracion(sentencia).map(({ nombre }) => nombre);
  });
}

function moduloGenerado({ plantilla, valores }: Generado): string {
  const nombres = exportacionesDeLaPlantilla(readFileSync(plantilla, 'utf8'));
  const sobran = Object.keys(valores).filter((nombre) => !nombres.includes(nombre));
  const faltan = nombres.filter((nombre) => !Object.hasOwn(valores, nombre));
  if (sobran.length || faltan.length) {
    throw new ServicioNoConstruible(
      `Los valores no coinciden con la plantilla de lo generado: faltan [${faltan.join(', ')}], sobran [${sobran.join(', ')}]`,
    );
  }
  return nombres.map((nombre) => `export const ${nombre} = ${JSON.stringify(valores[nombre])};\n`).join('');
}

function complementoGenerado(generado: Generado, leidos: Map<string, string>): Plugin {
  const plantilla = resolve(generado.plantilla);
  const politica = join(dirname(plantilla), MODULO_DE_LA_POLITICA);
  return {
    name: 'servicio-generado',
    setup(compilacion) {
      compilacion.onResolve({ filter: /politica\.js$/ }, ({ path, resolveDir }) =>
        resolve(resolveDir, path) === politica ? { path: politica } : undefined,
      );
      const contenidoDe = (path: string): string => {
        if (path === plantilla) {
          return moduloGenerado(generado);
        }
        return path === politica ? moduloDeLaPolitica() : readFileSync(path, 'utf8');
      };
      compilacion.onLoad({ filter: /\.js$/ }, ({ path }) => {
        const contents = contenidoDe(path);
        leidos.set(path, contents);
        return { contents, loader: 'js' };
      });
    },
  };
}

function formaEmpaquetada({ nombre, forma }: DeclaracionDeNivelSuperior): string {
  return `${forma === 'function' ? 'function' : 'var'} ${nombre}`;
}

function conservaLasDeclaraciones(leidos: ReadonlyMap<string, string>, salida: string): void {
  const esperadas = [...leidos.values()].flatMap((texto) =>
    declaracionesDeNivelSuperior(texto, 'module').map(formaEmpaquetada),
  );
  const emitidas = declaracionesDeNivelSuperior(salida, 'script').map(({ nombre, forma }) => `${forma} ${nombre}`);
  const repetidas = esperadas.filter((d, i) => esperadas.indexOf(d) !== i);
  const ausentes = esperadas.filter((d) => !emitidas.includes(d));
  const nuevas = emitidas.filter((d) => !esperadas.includes(d));
  if (repetidas.length || ausentes.length || nuevas.length) {
    throw new ServicioNoConstruible(
      `La construcción del service worker cambia sus declaraciones de nivel superior: repetidas entre módulos [${repetidas.join(', ')}], ausentes [${ausentes.join(', ')}], nuevas [${nuevas.join(', ')}]`,
    );
  }
}

const LINEA_CON_SOLO_ESPACIOS = /^[ \t]+\n/gmu;

async function sinLineasConSoloEspacios(texto: string): Promise<string> {
  const limpio = texto.replace(LINEA_CON_SOLO_ESPACIOS, '');
  const [antes, despues] = await Promise.all(
    [texto, limpio].map((codigo) => transform(codigo, { loader: 'js', minifyWhitespace: true })),
  );
  if (antes?.code !== despues?.code) {
    throw new ServicioNoConstruible('Quitar las líneas con solo espacios cambiaría el código del service worker');
  }
  return limpio;
}

export async function construirServicio(entrada: string, generado: Generado): Promise<string> {
  const leidos = new Map<string, string>();
  const plantilla = resolve(generado.plantilla);
  const resultado = await build({
    ...OPCIONES,
    entryPoints: [resolve(entrada)],
    outfile: 'service-worker.js',
    plugins: [complementoGenerado(generado, leidos)],
  });
  if (resultado.warnings.length) {
    throw new ServicioNoConstruible(
      `esbuild avisa al construir el service worker: ${resultado.warnings.map(({ text }) => text).join('; ')}`,
    );
  }
  if (!leidos.has(plantilla)) {
    throw new ServicioNoConstruible('La entrada del service worker no importa la plantilla de lo generado');
  }
  const [archivo, ...otros] = resultado.outputFiles;
  if (!archivo || otros.length) {
    throw new ServicioNoConstruible('La construcción del service worker debe dar un solo archivo');
  }
  const texto = await sinLineasConSoloEspacios(javascriptPublicado(archivo.text, 'script'));
  conservaLasDeclaraciones(leidos, texto);
  comprobarServicio(texto);
  return texto;
}

function nombreDePropiedad(nodo: Nodo): string | undefined {
  const propiedad = (nodo.type === 'MemberExpression' ? nodo.property : nodo.key) as Nodo | undefined;
  if (!propiedad) {
    return undefined;
  }
  if (propiedad.type === 'Identifier' && !nodo.computed) {
    return propiedad.name as string;
  }
  return propiedad.type === 'Literal' && typeof propiedad.value === 'string' ? propiedad.value : undefined;
}

const NOMBRES_PROHIBIDOS: ReadonlyMap<string, string> = new Map([
  ['importScripts', 'carga guiones con importScripts'],
  ['eval', 'evalúa texto con eval'],
  ['createPolicy', 'crea una política de Trusted Types'],
]);

function nombreDelNodo(nodo: Nodo): string | undefined {
  if (nodo.type === 'Identifier') {
    return nodo.name as string;
  }
  return nodo.type === 'MemberExpression' || nodo.type === 'Property' ? nombreDePropiedad(nodo) : undefined;
}

function construyeConFunction(nodo: Nodo): boolean {
  if ((nodo.type !== 'NewExpression' && nodo.type !== 'CallExpression') || !esNodo(nodo.callee)) {
    return false;
  }
  return nombreDelNodo(nodo.callee) === 'Function';
}

function prohibido(nodo: Nodo): string | undefined {
  if (nodo.type === 'ImportDeclaration' || nodo.type === 'ImportExpression' || nodo.type === 'MetaProperty') {
    return 'importa un módulo';
  }
  if (nodo.type.startsWith('Export')) {
    return 'exporta un nombre';
  }
  const nombre = nombreDelNodo(nodo);
  const motivo = nombre === undefined ? undefined : NOMBRES_PROHIBIDOS.get(nombre);
  return motivo ?? (construyeConFunction(nodo) ? 'construye código con Function' : undefined);
}

function codigoProhibido(texto: string): string[] {
  let programa: Nodo;
  try {
    programa = parse(texto, { ecmaVersion: 'latest', sourceType: 'module' }) as unknown as Nodo;
  } catch {
    programa = parse(texto, { ecmaVersion: 'latest', sourceType: 'script' }) as unknown as Nodo;
  }
  return [...nodos(programa)].flatMap((nodo) => {
    const motivo = prohibido(nodo);
    return motivo ? [`${motivo} (posición ${nodo.start})`] : [];
  });
}

function choquesConElAmbitoGlobal(texto: string): string[] {
  try {
    return declaracionesDeNivelSuperior(texto, 'script')
      .filter(({ nombre }) => NOMBRES_DEL_AMBITO_GLOBAL.has(nombre))
      .map(({ nombre }) => `declara «${nombre}», que ya es del ámbito global del Worker`);
  } catch (error) {
    return [`no es un guion clásico: ${(error as Error).message}`];
  }
}

export function comprobarServicio(texto: string): void {
  const motivos = codigoProhibido(texto);
  if (!motivos.length) {
    motivos.push(...choquesConElAmbitoGlobal(texto));
  }
  if (motivos.length) {
    throw new ServicioNoConstruible(`El service worker no se puede publicar: ${[...new Set(motivos)].join('; ')}`);
  }
}
