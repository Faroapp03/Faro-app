/**
 * @typedef {'es' | 'ca'} Idioma
 */
/**
 * @typedef {Record<string, string>} Diccionario
 */
/**
 * @typedef {{ clave: string, valores: Valores }} Traducible
 */
/**
 * @typedef {{ literal: string, idioma: string }} LiteralEnIdioma
 */
/**
 * @typedef {Object} ConVersiones
 * @property {Partial<Record<Idioma, string | null>>} versiones
 * @property {((version: string, idioma: Idioma) => string) | null} forma
 */
/**
 * @typedef {Traducible | LiteralEnIdioma | ConVersiones | string | number | null | undefined} Parte
 */
/**
 * @typedef {Record<string, Parte>} Valores
 */

/**
 * @type {readonly Idioma[]}
 */
export const IDIOMAS = Object.freeze(['es', 'ca']);
/** @type {Idioma} */
export const IDIOMA_DE_PARTIDA = 'es';
/**
 * @type {Partial<Record<Idioma, Diccionario>>}
 */
const diccionarios = {};
/**
 * @type {readonly string[]}
 */
export const ATRIBUTOS_TRADUCIBLES = Object.freeze(['aria-label', 'alt', 'title', 'placeholder', 'content']);
const MARCADOR = /\{([a-z]\w*)\}/gi;

/**
 * @type {Idioma}
 */
let idiomaEnCurso = IDIOMA_DE_PARTIDA;

/**
 * @param {Idioma} idioma
 * @param {Diccionario} diccionario
 * @returns {void}
 */
export function registrarDiccionario(idioma, diccionario) {
  diccionarios[idioma] = diccionario;
}

/**
 * @param {string} idioma
 * @returns {boolean}
 */
export function hayDiccionario(idioma) {
  return Object.hasOwn(diccionarios, idioma);
}

/**
 * @param {unknown} valor
 * @returns {valor is Idioma}
 */
export function esIdioma(valor) {
  return IDIOMAS.some((idioma) => idioma === valor);
}

/**
 * @returns {Idioma}
 */
export function idiomaActual() {
  return idiomaEnCurso;
}

/**
 * @param {string | undefined} idioma
 * @returns {Idioma}
 */
export function fijarIdioma(idioma) {
  if (esIdioma(idioma)) {
    idiomaEnCurso = idioma;
  }
  return idiomaEnCurso;
}

/**
 * @param {string} clave
 * @param {Valores} [valores]
 * @returns {Traducible}
 */
export function traducible(clave, valores = {}) {
  return { clave, valores };
}

/**
 * @param {string} literal
 * @param {string} idioma
 * @returns {LiteralEnIdioma}
 */
export function enIdioma(literal, idioma) {
  return { literal, idioma };
}

/**
 * @param {ConVersiones['versiones']} versiones
 * @param {ConVersiones['forma']} [forma]
 * @returns {ConVersiones}
 */
export function conVersiones(versiones, forma = null) {
  return { versiones, forma };
}

/** @param {unknown} parte @returns {parte is Traducible} */
export function esTraducible(parte) {
  return typeof parte === 'object' && parte !== null && 'clave' in parte && typeof parte.clave === 'string';
}
/** @param {unknown} parte @returns {parte is LiteralEnIdioma} */
export function esLiteralEnIdioma(parte) {
  return typeof parte === 'object' && parte !== null && 'literal' in parte && typeof parte.literal === 'string';
}
/** @param {unknown} parte @returns {parte is ConVersiones} */
export function esConVersiones(parte) {
  return (
    typeof parte === 'object' &&
    parte !== null &&
    'versiones' in parte &&
    typeof parte.versiones === 'object' &&
    parte.versiones !== null
  );
}

/**
 * @param {Pick<ConVersiones, 'versiones'>} dato
 * @returns {Idioma}
 */
export function idiomaDeLaVersion({ versiones }) {
  return typeof versiones[idiomaEnCurso] === 'string' ? idiomaEnCurso : IDIOMA_DE_PARTIDA;
}

/** @param {ConVersiones} parte @returns {string} */
function versionEnCurso(parte) {
  const idioma = idiomaDeLaVersion(parte);
  const version = parte.versiones[idioma] ?? '';
  return parte.forma ? parte.forma(version, idioma) : version;
}

/**
 * @param {string} clave
 * @returns {string | undefined}
 */
function plantilla(clave) {
  const actual = diccionarios[idiomaEnCurso];
  const partida = diccionarios[IDIOMA_DE_PARTIDA];
  const elegida = actual && Object.hasOwn(actual, clave) ? actual[clave] : undefined;
  return elegida ?? (partida && Object.hasOwn(partida, clave) ? partida[clave] : undefined);
}

/**
 * @param {Parte} parte
 * @returns {string}
 */
export function resolver(parte) {
  if (esTraducible(parte)) {
    return texto(parte.clave, parte.valores);
  }
  if (esConVersiones(parte)) {
    return versionEnCurso(parte);
  }
  if (esLiteralEnIdioma(parte)) {
    return parte.literal;
  }
  return String(parte ?? '');
}

/**
 * @param {string} clave
 * @param {Valores} [valores]
 * @returns {string}
 */
export function texto(clave, valores = {}) {
  const base = plantilla(clave);
  if (base === undefined) {
    return clave;
  }
  return base.replace(MARCADOR, (marcador, nombre) => (nombre in valores ? resolver(valores[nombre]) : marcador));
}
