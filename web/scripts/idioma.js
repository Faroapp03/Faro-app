import { cargarDiccionario } from '../idiomas/cargar.js';
import {
  ATRIBUTOS_TRADUCIBLES,
  esConVersiones,
  esIdioma,
  esLiteralEnIdioma,
  esTraducible,
  fijarIdioma,
  hayDiccionario,
  IDIOMA_DE_PARTIDA,
  idiomaActual,
  idiomaDeLaVersion,
  resolver,
  texto,
} from './textos.js';
import { versionCambiada } from './version.js';

/** @import { ConVersiones, Idioma, Parte, Valores } from './textos.js' */

const CLAVE_IDIOMA = 'faro-idioma';
const CON_CLAVE = [
  '[data-texto]',
  '[data-dato]',
  ...ATRIBUTOS_TRADUCIBLES.map((atributo) => `[data-texto-${atributo}]`),
  ...ATRIBUTOS_TRADUCIBLES.map((atributo) => `[data-dato-${atributo}]`),
].join(',');
const MARCA_DE_HIJO = /(\{\d+\})/;
const POSICION_DE_HIJO = /^\{(\d+)\}$/;
const MEDIDA_DEL_CAMBIO = 'faro-cambio-de-idioma';
/**
 * @type {Record<Idioma, string>}
 */
const MANIFIESTOS = Object.freeze({ es: 'manifest.webmanifest', ca: 'manifest-ca.webmanifest' });
const raiz = document.documentElement;

/**
 * @type {WeakMap<HTMLElement, Map<string, Valores>>}
 */
const valoresDe = new WeakMap();
/**
 * @type {WeakMap<HTMLElement, Element[]>}
 */
const hijosDe = new WeakMap();
/**
 * @type {WeakMap<HTMLElement, ConVersiones>}
 */
const datoDe = new WeakMap();
/**
 * @type {WeakMap<HTMLElement, Map<string, ConVersiones>>}
 */
const datosDeAtributos = new WeakMap();
/** @type {Set<(idioma: Idioma) => void>} */
const alCambiar = new Set();
/**
 * @type {string | null}
 */
let idiomaPedido = null;

export class VersionNueva extends Error {
  /** @override */
  name = 'VersionNueva';
}

export class DiccionarioNoCargado extends Error {
  /** @override */
  name = 'DiccionarioNoCargado';
}

/**
 * @param {string} atributo
 * @returns {string}
 */
function atributoDeTexto(atributo) {
  return `data-texto-${atributo}`;
}
/**
 * @param {string} atributo
 * @returns {string}
 */
function atributoDeDato(atributo) {
  return `data-dato-${atributo}`;
}

function hayTextos() {
  return hayDiccionario(idiomaActual()) || hayDiccionario(IDIOMA_DE_PARTIDA);
}

/**
 * @template Valor
 * @param {WeakMap<HTMLElement, Map<string, Valor>>} mapa
 * @param {HTMLElement} elemento
 * @param {string} atributo
 * @param {Valor} valor
 * @returns {void}
 */
function guardarEnMapa(mapa, elemento, atributo, valor) {
  const delElemento = mapa.get(elemento) ?? new Map();
  delElemento.set(atributo, valor);
  mapa.set(elemento, delElemento);
}

/**
 * @param {HTMLElement} elemento
 * @param {string} atributo
 * @param {Valores} valores
 * @returns {void}
 */
function guardarValores(elemento, atributo, valores) {
  guardarEnMapa(valoresDe, elemento, atributo, valores);
}

/** @param {HTMLElement} elemento @param {string} atributo @returns {Valores} */
function valoresGuardados(elemento, atributo) {
  return valoresDe.get(elemento)?.get(atributo) ?? {};
}

/**
 * @param {HTMLElement} elemento
 * @returns {Element[]}
 */
function hijosOriginales(elemento) {
  let hijos = hijosDe.get(elemento);
  if (!hijos) {
    hijos = [...elemento.children];
    hijosDe.set(elemento, hijos);
  }
  return hijos;
}

/**
 * @param {string} plantilla
 * @param {Element[]} hijos
 * @returns {Node[]}
 */
function nodosDePlantilla(plantilla, hijos) {
  return plantilla
    .split(MARCA_DE_HIJO)
    .filter(Boolean)
    .map((parte) => {
      const posicion = POSICION_DE_HIJO.exec(parte);
      return posicion ? hijos[Number(posicion[1])] : document.createTextNode(parte);
    })
    .filter((nodo) => nodo !== undefined);
}

/**
 * @param {HTMLElement} elemento
 */
function marcarIdiomaSiHaceFalta(elemento) {
  const propio = elemento.dataset.idiomaPropio;
  if (propio) {
    elemento.lang = propio;
    return;
  }
  const antecesor = elemento.parentElement?.closest('[lang]');
  const heredado = antecesor && 'lang' in antecesor && typeof antecesor.lang === 'string' ? antecesor.lang : raiz.lang;
  if (heredado !== idiomaActual() || elemento.hasAttribute('lang')) {
    elemento.lang = idiomaActual();
  }
}

/** @param {HTMLElement} elemento */
function escribirContenido(elemento) {
  const clave = elemento.dataset.texto;
  if (!hayTextos() || !clave) {
    return;
  }
  const valor = texto(clave, valoresGuardados(elemento, ''));
  const hijos = hijosOriginales(elemento);
  if (hijos.length) {
    elemento.replaceChildren(...nodosDePlantilla(valor, hijos));
  } else if (elemento.textContent !== valor) {
    elemento.textContent = valor;
  }
  marcarIdiomaSiHaceFalta(elemento);
}

/**
 * @param {HTMLElement} elemento
 */
function escribirDato(elemento) {
  const dato = datoDe.get(elemento);
  if (!dato) {
    return;
  }
  const valor = resolver(dato);
  if (elemento.textContent !== valor) {
    elemento.textContent = valor;
  }
  elemento.lang = idiomaDeLaVersion(dato);
}

/** @param {HTMLElement} elemento @param {string} atributo */
function escribirAtributoConClave(elemento, atributo) {
  const clave = elemento.getAttribute(atributoDeTexto(atributo));
  if (!hayTextos() || !clave) {
    return;
  }
  elemento.setAttribute(atributo, texto(clave, valoresGuardados(elemento, atributo)));
}

/**
 * @param {HTMLElement} elemento
 * @param {string} atributo
 */
function escribirAtributoConDato(elemento, atributo) {
  const dato = datosDeAtributos.get(elemento)?.get(atributo);
  if (!dato) {
    return;
  }
  elemento.setAttribute(atributo, resolver(dato));
  elemento.lang = idiomaDeLaVersion(dato);
}

/**
 * @param {HTMLElement} elemento
 */
function traducirElemento(elemento) {
  if (elemento.dataset.texto) {
    escribirContenido(elemento);
  }
  if ('dato' in elemento.dataset) {
    escribirDato(elemento);
  }
  for (const atributo of ATRIBUTOS_TRADUCIBLES) {
    if (elemento.hasAttribute(atributoDeTexto(atributo))) {
      escribirAtributoConClave(elemento, atributo);
    }
    if (elemento.hasAttribute(atributoDeDato(atributo))) {
      escribirAtributoConDato(elemento, atributo);
    }
  }
}

function traducirPagina() {
  for (const elemento of document.querySelectorAll(CON_CLAVE)) {
    if (elemento instanceof HTMLElement) {
      traducirElemento(elemento);
    }
  }
}

/** @param {Idioma} idioma */
function recordarIdioma(idioma) {
  try {
    localStorage.setItem(CLAVE_IDIOMA, idioma);
  } catch {}
}

function marcarIdiomaDeLaPagina() {
  raiz.lang = idiomaActual();
  raiz.dataset.idioma = idiomaActual();
  const enlace = document.querySelector('link[rel=manifest]');
  const ruta = enlace?.getAttribute('href');
  if (enlace && ruta) {
    enlace.setAttribute('href', new URL(MANIFIESTOS[idiomaActual()], new URL(ruta, document.baseURI)).href);
  }
}

/**
 * @param {Idioma} idioma
 */
function aplicarIdioma(idioma) {
  const inicio = performance.now();
  fijarIdioma(idioma);
  marcarIdiomaDeLaPagina();
  traducirPagina();
  for (const funcion of alCambiar) {
    avisarConsumidor(funcion, idioma);
  }
  performance.measure(MEDIDA_DEL_CAMBIO, { start: inicio });
}

/**
 * @param {(idioma: Idioma) => void} funcion
 * @param {Idioma} idioma
 */
function avisarConsumidor(funcion, idioma) {
  try {
    Promise.resolve(funcion(idioma)).catch((error) => console.error(error));
  } catch (error) {
    console.error(error);
  }
}

/**
 * @param {Idioma} idioma
 */
async function traerDiccionario(idioma) {
  if (hayDiccionario(idioma)) {
    return;
  }
  if (versionCambiada()) {
    throw new VersionNueva(`El diccionario «${idioma}» llegaría de otra versión de Faro`);
  }
  try {
    await cargarDiccionario(idioma);
  } catch (error) {
    throw new DiccionarioNoCargado(`El diccionario «${idioma}» no ha llegado`, { cause: error });
  }
}

/**
 * @param {Idioma} idioma
 */
async function seHaCargado(idioma) {
  try {
    await cargarDiccionario(idioma);
    return true;
  } catch (error) {
    console.warn(`Faro no ha podido cargar el diccionario «${idioma}».`, error);
    return false;
  }
}

/**
 * @template {HTMLElement} Elemento
 * @param {Elemento} elemento
 * @param {Parte} parte
 * @returns {Elemento}
 */
export function escribir(elemento, parte) {
  elemento.removeAttribute('data-texto');
  elemento.removeAttribute('data-dato');
  if (esTraducible(parte)) {
    elemento.dataset.texto = parte.clave;
    guardarValores(elemento, '', parte.valores);
    escribirContenido(elemento);
    return elemento;
  }
  if (esConVersiones(parte)) {
    elemento.dataset.dato = '';
    datoDe.set(elemento, parte);
    escribirDato(elemento);
    return elemento;
  }
  if (esLiteralEnIdioma(parte)) {
    elemento.textContent = parte.literal;
    elemento.lang = parte.idioma;
    return elemento;
  }
  elemento.textContent = String(parte ?? '');
  return elemento;
}

/**
 * @template {HTMLElement} Elemento
 * @param {Elemento} elemento
 * @param {string} idioma
 * @returns {Elemento}
 */
export function marcarIdiomaPropio(elemento, idioma) {
  elemento.dataset.idiomaPropio = idioma;
  elemento.lang = idioma;
  return elemento;
}

/**
 * @param {HTMLElement} elemento
 * @param {string} atributo
 * @param {Parte} parte
 * @returns {void}
 */
export function escribirAtributo(elemento, atributo, parte) {
  elemento.removeAttribute(atributoDeTexto(atributo));
  elemento.removeAttribute(atributoDeDato(atributo));
  if (esConVersiones(parte)) {
    guardarEnMapa(datosDeAtributos, elemento, atributo, parte);
    elemento.setAttribute(atributoDeDato(atributo), '');
    escribirAtributoConDato(elemento, atributo);
    return;
  }
  if (!esTraducible(parte)) {
    elemento.setAttribute(atributo, String(parte ?? ''));
    return;
  }
  elemento.setAttribute(atributoDeTexto(atributo), parte.clave);
  guardarValores(elemento, atributo, parte.valores);
  escribirAtributoConClave(elemento, atributo);
}

/**
 * @returns {void}
 */
export function reescribirTextos() {
  traducirPagina();
}

/**
 * @param {(idioma: Idioma) => void} funcion
 * @param {{ signal?: AbortSignal }} [opciones]
 * @returns {void}
 */
export function alCambiarIdioma(funcion, { signal } = {}) {
  if (signal?.aborted) {
    return;
  }
  alCambiar.add(funcion);
  signal?.addEventListener('abort', () => alCambiar.delete(funcion), { once: true });
}

/**
 * @param {string} idioma
 * @returns {Promise<void>}
 */
export async function cambiarIdioma(idioma) {
  if (!esIdioma(idioma)) {
    return;
  }
  idiomaPedido = idioma;
  if (idioma === idiomaActual()) {
    return;
  }
  try {
    await traerDiccionario(idioma);
  } catch (error) {
    if (idiomaPedido === idioma) {
      throw error;
    }
    return;
  }
  if (idiomaPedido !== idioma) {
    return;
  }
  recordarIdioma(idioma);
  aplicarIdioma(idioma);
}

/**
 * @returns {Promise<boolean>}
 */
export async function iniciarIdioma() {
  const elegido = esIdioma(raiz.dataset.idioma) ? raiz.dataset.idioma : IDIOMA_DE_PARTIDA;
  const conElElegido = await seHaCargado(elegido);
  if (!conElElegido) {
    await seHaCargado(IDIOMA_DE_PARTIDA);
  }
  fijarIdioma(conElElegido ? elegido : IDIOMA_DE_PARTIDA);
  marcarIdiomaDeLaPagina();
  traducirPagina();
  delete raiz.dataset.traduciendo;
  return conElElegido;
}
