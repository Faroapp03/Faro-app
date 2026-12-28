import { esIdioma, hayDiccionario, registrarDiccionario } from '../scripts/textos.js';

/** @import { Diccionario, Idioma } from '../scripts/textos.js' */

/**
 * @type {Record<Idioma, (marca: string) => Promise<{ default: Diccionario }>>}
 */
const DICCIONARIOS = {
  es: (marca) => (marca ? import(new URL(`./es.js${marca}`, import.meta.url).href) : import('./es.js')),
  ca: (marca) => (marca ? import(new URL(`./ca.js${marca}`, import.meta.url).href) : import('./ca.js')),
};

/**
 * @type {Map<Idioma, number>}
 */
const fallos = new Map();

/**
 * @param {Idioma} idioma
 * @returns {string}
 */
function marcaDelIntento(idioma) {
  const intentos = fallos.get(idioma);
  return intentos === undefined ? '' : `#reintento-${intentos}`;
}

/**
 * @param {Idioma} idioma
 * @returns {Promise<void>}
 */
export async function cargarDiccionario(idioma) {
  if (!esIdioma(idioma) || hayDiccionario(idioma)) {
    return;
  }
  try {
    const modulo = await DICCIONARIOS[idioma](marcaDelIntento(idioma));
    registrarDiccionario(idioma, modulo.default);
  } catch (error) {
    fallos.set(idioma, (fallos.get(idioma) ?? 0) + 1);
    throw error;
  }
}
