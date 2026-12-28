import '../compatibilidad.js';
import { esObjeto } from '../json.js';
import { CABECERA_CONTRATO, CONTRATO_API } from '../protocolo-web.js';
import { MS_POR_SEGUNDO } from '../tiempo.js';
import { BYTES_POR_MIB } from '../unidades.js';
import { versionDelServicio } from '../version-del-servicio.js';

const SALUD = '/api/salud';
const TRABAJADOR = 'service-worker.js';
const SEGUNDOS_DE_ESPERA = 6;
export const ESPERA_MS = SEGUNDOS_DE_ESPERA * MS_POR_SEGUNDO;
const MIB_DE_ESPACIO_JUSTO = 50;
const ESPACIO_JUSTO = MIB_DE_ESPACIO_JUSTO * BYTES_POR_MIB;
const MIB_POR_GIB = 1024;

/**
 * @type {ReadonlyArray<Readonly<{ nombre: string, imprescindible: boolean, detecta: (nav: Navigator) => boolean }>>}
 */
const FUNCIONES_DEL_NAVEGADOR = Object.freeze([
  Object.freeze({ nombre: 'fetch', imprescindible: true, detecta: () => typeof globalThis.fetch === 'function' }),
  Object.freeze({
    nombre: 'AbortController',
    imprescindible: true,
    detecta: () => typeof globalThis.AbortController === 'function',
  }),
  Object.freeze({
    nombre: 'TextEncoder',
    imprescindible: true,
    detecta: () => typeof globalThis.TextEncoder === 'function',
  }),
  Object.freeze({ nombre: 'URL', imprescindible: true, detecta: () => typeof globalThis.URL === 'function' }),
  Object.freeze({ nombre: 'Intl', imprescindible: true, detecta: () => typeof globalThis.Intl === 'object' }),
  Object.freeze({
    nombre: 'serviceWorker',
    imprescindible: false,
    detecta: (/** @type {Navigator} */ nav) => 'serviceWorker' in nav,
  }),
  Object.freeze({ nombre: 'caches', imprescindible: false, detecta: () => 'caches' in globalThis }),
  Object.freeze({ nombre: 'localStorage', imprescindible: false, detecta: hayAlmacenLocal }),
]);
const IMPRESCINDIBLES = Object.freeze(
  FUNCIONES_DEL_NAVEGADOR.filter(({ imprescindible }) => imprescindible).map(({ nombre }) => nombre),
);
const CONVENIENTES = Object.freeze(
  FUNCIONES_DEL_NAVEGADOR.filter(({ imprescindible }) => !imprescindible).map(({ nombre }) => nombre),
);

/**
 * @returns {null}
 */
function nada() {
  return null;
}

/** @returns {boolean} */
function hayAlmacenLocal() {
  try {
    return Boolean(globalThis.localStorage);
  } catch {
    return false;
  }
}

/**
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const CASOS_POR_COMPROBACION = Object.freeze({
  navegador: Object.freeze(['completo', 'sin-copia', 'viejo']),
  conexion: Object.freeze(['con-red', 'sin-red', 'sin-servidor']),
  servidor: Object.freeze(['responde', 'sin-respuesta', 'error']),
  copia: Object.freeze(['no-admite', 'sin-copia', 'anterior', 'al-dia', 'sin-comparar']),
  espacio: Object.freeze(['holgado', 'justo', 'sin-dato']),
  idioma: Object.freeze(['castellano', 'catalan']),
});

const SIN_DATO = '?';

/**
 * @typedef {'bien' | 'atencion' | 'fallo'} Semaforo
 * @typedef {Object} Resultado
 * @property {string} id
 * @property {Semaforo} semaforo
 * @property {string} caso
 * @property {Record<string, string>} valores
 * @typedef {Object} Entorno
 * @property {(direccion: string, opciones: RequestInit) => Promise<Response>} fetch
 * @property {{ keys(): Promise<string[]> } | undefined} caches
 * @property {{ href: string }} location
 * @property {boolean} enLinea
 * @property {string} idiomaNavegador
 * @property {boolean} controlada
 * @property {() => Promise<{ usage?: number, quota?: number } | null>} estimarEspacio
 * @property {Record<string, boolean>} funciones
 */

/**
 * @param {string} id
 * @param {Semaforo} semaforo
 * @param {string} caso
 * @param {Record<string, string>} [valores]
 * @returns {Resultado}
 */
function resultado(id, semaforo, caso, valores = {}) {
  if (!CASOS_POR_COMPROBACION[id]?.includes(caso)) {
    throw new Error(`Caso sin textos en el diagnóstico: ${id}.${caso}`);
  }
  return { id, semaforo, caso, valores };
}

/**
 * @param {unknown} objeto
 * @param {string} campo
 * @returns {string | null}
 */
function textoOpcionalDe(objeto, campo) {
  const valor = esObjeto(objeto) ? objeto[campo] : null;
  return typeof valor === 'string' ? valor : null;
}

/**
 * @param {Entorno} entorno
 * @param {string} direccion
 * @returns {Promise<Response | null>}
 */
async function pedir(entorno, direccion) {
  try {
    return await entorno.fetch(direccion, {
      cache: 'no-store',
      signal: AbortSignal.timeout(ESPERA_MS),
      ...(direccion === SALUD ? { headers: { [CABECERA_CONTRATO]: String(CONTRATO_API) } } : {}),
    });
  } catch {
    return null;
  }
}

/**
 * @param {Entorno} entorno
 * @returns {Promise<{ estado: number, cuerpo: unknown } | null>}
 */
async function leerSalud(entorno) {
  const respuesta = await pedir(entorno, SALUD);
  if (!respuesta) {
    return null;
  }
  /** @type {unknown} */
  const cuerpo = await respuesta.json().catch(nada);
  return { estado: respuesta.status, cuerpo: respuesta.ok ? cuerpo : null };
}

/**
 * @param {Entorno} entorno
 * @returns {Promise<string | null>}
 */
async function versionPublicada(entorno) {
  const respuesta = await pedir(entorno, TRABAJADOR);
  if (!respuesta?.ok) {
    return null;
  }
  const cuerpo = await respuesta.text().catch(nada);
  return cuerpo === null ? null : versionDelServicio(cuerpo);
}

/**
 * @param {Entorno} entorno
 * @returns {Promise<string[]>}
 */
async function versionesInstaladas(entorno) {
  if (!entorno.caches) {
    return [];
  }
  const prefijo = `faro:${new URL('./', entorno.location.href).href}:`;
  const nombres = await entorno.caches.keys().catch(() => /** @type {string[]} */ ([]));
  return nombres
    .filter((nombre) => nombre.startsWith(prefijo))
    .map((nombre) => nombre.slice(prefijo.length).replace(/\+[0-9a-f]{16}$/, ''));
}

/**
 * @param {number} bytes
 * @returns {string}
 */
export function tamano(bytes) {
  const megas = bytes / BYTES_POR_MIB;
  return megas >= MIB_POR_GIB ? `${(megas / MIB_POR_GIB).toFixed(1).replace('.', ',')} GB` : `${Math.round(megas)} MB`;
}

/**
 * @param {Record<string, boolean>} funciones
 * @returns {Resultado}
 */
export function comprobarNavegador(funciones) {
  const faltan = (/** @type {readonly string[]} */ lista) => lista.filter((nombre) => !funciones[nombre]);
  const imprescindibles = faltan(IMPRESCINDIBLES);
  if (imprescindibles.length) {
    return resultado('navegador', 'fallo', 'viejo', { faltan: imprescindibles.join(', ') });
  }
  const convenientes = faltan(CONVENIENTES);
  if (convenientes.length) {
    return resultado('navegador', 'atencion', 'sin-copia', { faltan: convenientes.join(', ') });
  }
  return resultado('navegador', 'bien', 'completo');
}

/**
 * @param {boolean} enLinea
 * @param {{ cuerpo?: unknown, estado?: number } | null} salud
 * @returns {Resultado[]}
 */
export function comprobarServidor(enLinea, salud) {
  if (!salud) {
    const conexion = resultado('conexion', 'fallo', enLinea ? 'sin-servidor' : 'sin-red');
    return [conexion, resultado('servidor', 'fallo', 'sin-respuesta')];
  }
  const conexion = resultado('conexion', 'bien', 'con-red');
  if (!esObjeto(salud.cuerpo) || salud.cuerpo.estado !== 'ok') {
    return [conexion, resultado('servidor', 'fallo', 'error', { estado: String(salud.estado ?? '?') })];
  }
  const version = textoOpcionalDe(salud.cuerpo, 'version') ?? SIN_DATO;
  return [conexion, resultado('servidor', 'bien', 'responde', { version })];
}

/**
 * @param {{ admite: boolean, controlada: boolean, instaladas: string[], publicada: string | null }} copia
 * @returns {Resultado}
 */
export function comprobarCopia({ admite, controlada, instaladas, publicada }) {
  if (!admite) {
    return resultado('copia', 'atencion', 'no-admite');
  }
  if (!controlada || !instaladas.length) {
    return resultado('copia', 'atencion', 'sin-copia');
  }
  const ultimaGuardada = /** @type {string} */ (instaladas[instaladas.length - 1]);
  if (publicada === null) {
    return resultado('copia', 'bien', 'sin-comparar', { instalada: ultimaGuardada });
  }
  const instalada = instaladas.includes(publicada) ? publicada : ultimaGuardada;
  if (instalada !== publicada) {
    return resultado('copia', 'atencion', 'anterior', { instalada, publicada });
  }
  return resultado('copia', 'bien', 'al-dia', { instalada });
}

/**
 * @param {{ usage?: number, quota?: number } | null} estimacion
 * @returns {Resultado}
 */
export function comprobarEspacio(estimacion) {
  if (!estimacion?.quota) {
    return resultado('espacio', 'bien', 'sin-dato');
  }
  const libre = estimacion.quota - (estimacion.usage ?? 0);
  const valores = { usado: tamano(estimacion.usage ?? 0), libre: tamano(libre) };
  const justo = libre < ESPACIO_JUSTO;
  return resultado('espacio', justo ? 'atencion' : 'bien', justo ? 'justo' : 'holgado', valores);
}

/**
 * @param {string} pagina
 * @param {string} navegador
 * @returns {Resultado}
 */
export function comprobarIdioma(pagina, navegador) {
  return resultado('idioma', 'bien', pagina === 'ca' ? 'catalan' : 'castellano', { navegador: navegador || '?' });
}

/** @returns {Entorno} */
export function entornoDelNavegador() {
  const { navigator: navegador } = globalThis;
  return {
    fetch: (/** @type {string} */ direccion, /** @type {RequestInit} */ opciones) =>
      globalThis.fetch(direccion, opciones),
    caches: globalThis.caches,
    location: globalThis.location,
    enLinea: navegador.onLine,
    idiomaNavegador: navegador.language,
    controlada: Boolean(navegador.serviceWorker?.controller),
    estimarEspacio: () => navegador.storage?.estimate?.() ?? Promise.resolve(null),
    funciones: Object.fromEntries(FUNCIONES_DEL_NAVEGADOR.map(({ nombre, detecta }) => [nombre, detecta(navegador)])),
  };
}

/**
 * @param {Entorno} entorno
 * @param {string} idiomaPagina
 * @returns {Promise<{ version: string | null, resultados: Resultado[] }>}
 */
export async function comprobarTodo(entorno, idiomaPagina) {
  const [salud, publicada, instaladas, estimacion] = await Promise.all([
    leerSalud(entorno),
    versionPublicada(entorno),
    versionesInstaladas(entorno),
    entorno.estimarEspacio().catch(nada),
  ]);
  const copia = {
    admite: Boolean(entorno.funciones.serviceWorker),
    controlada: entorno.controlada,
    instaladas,
    publicada,
  };
  return {
    version: textoOpcionalDe(salud?.cuerpo, 'version'),
    resultados: [
      comprobarNavegador(entorno.funciones),
      ...comprobarServidor(entorno.enLinea, salud),
      comprobarCopia(copia),
      comprobarEspacio(estimacion),
      comprobarIdioma(idiomaPagina, entorno.idiomaNavegador),
    ],
  };
}
