import { conVersiones, IDIOMA_DE_PARTIDA } from '../textos.js';

/** @import { ConVersiones, Idioma } from '../textos.js' */
/** @import { ParDeTraduccion } from './traduccion-api.js' */

/**
 * @typedef {{ versiones: ConVersiones['versiones'], origenes: Set<string> }} Apunte
 */

/**
 * @type {Map<string, Apunte>}
 */
const apuntados = new Map();

/** @param {string} castellano @returns {Apunte} */
function apunteDe(castellano) {
  let apunte = apuntados.get(castellano);
  if (!apunte) {
    apunte = { versiones: { [IDIOMA_DE_PARTIDA]: castellano }, origenes: new Set() };
    apuntados.set(castellano, apunte);
  }
  return apunte;
}

/**
 * @param {Apunte['versiones']} versiones
 * @param {Idioma} idioma
 * @param {string | null | undefined} traduccion
 */
function apuntarVersion(versiones, idioma, traduccion) {
  const hayTraduccion = typeof traduccion === 'string' && traduccion.trim() !== '';
  versiones[idioma] = hayTraduccion ? traduccion : (versiones[idioma] ?? null);
}

/**
 * @param {ParDeTraduccion[]} pares
 * @param {Idioma} idioma
 * @returns {void}
 */
export function apuntarTraducciones(pares, idioma) {
  for (const { castellano, traduccion, origen } of pares) {
    if (!castellano) {
      continue;
    }
    const apunte = apunteDe(castellano);
    if (origen) {
      apunte.origenes.add(origen);
    }
    if (idioma !== IDIOMA_DE_PARTIDA) {
      apuntarVersion(apunte.versiones, idioma, traduccion);
    }
  }
}

/**
 * @param {string} castellano
 * @param {ConVersiones['forma']} [forma]
 * @returns {ConVersiones}
 */
export function datoOficial(castellano, forma) {
  return conVersiones(apunteDe(castellano).versiones, forma);
}

/**
 * @param {string} castellano
 * @param {Idioma} idioma
 * @returns {string}
 */
export function datoEn(castellano, idioma) {
  const version = apuntados.get(castellano)?.versiones[idioma];
  return typeof version === 'string' ? version : castellano;
}

/**
 * @param {Idioma} idioma
 * @returns {string[]}
 */
export function origenesSinTraduccion(idioma) {
  /** @type {Set<string>} */
  const origenes = new Set();
  for (const { versiones, origenes: suyos } of apuntados.values()) {
    if (versiones[idioma] !== undefined) {
      continue;
    }
    for (const origen of suyos) {
      origenes.add(origen);
    }
  }
  return [...origenes];
}

/**
 * @param {Idioma} idioma
 * @returns {boolean}
 */
export function hayTraduccionEn(idioma) {
  if (idioma === IDIOMA_DE_PARTIDA) {
    return false;
  }
  return [...apuntados.values()].some(({ versiones }) => typeof versiones[idioma] === 'string');
}

/**
 * @returns {void}
 */
export function olvidarTraducciones() {
  apuntados.clear();
}
