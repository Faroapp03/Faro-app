import { cifra } from '../cifras.js';

const MARCAS_DIACRITICAS = /[\u0300-\u036f]/g;
const ORDEN_ALFABETICO = new Intl.Collator('es', { sensitivity: 'base' });
const DECIMALES_DE_LA_NOTA = 2;
const LETRA = /\p{L}/gu;
const SEPARADORES = /[^\p{L}\p{N}\p{M}]+/gu;
const SUSTITUTO_ALTO = { desde: 0xd800, hasta: 0xdbff };

/**
 * @param {string} texto
 * @param {number} letras
 */
function prefijoDelRecorte(texto, letras) {
  const ultima = texto.charCodeAt(letras - 2);
  const partido = ultima >= SUSTITUTO_ALTO.desde && ultima <= SUSTITUTO_ALTO.hasta;
  return texto.slice(0, partido ? letras - 2 : letras - 1);
}

/**
 * @param {number} valor
 * @returns {string}
 */
export function formatearNumero(valor) {
  return cifra(valor);
}

/**
 * @param {number} valor
 * @returns {string}
 */
export function formatearNota(valor) {
  return cifra(valor, DECIMALES_DE_LA_NOTA);
}

/**
 * @param {string} texto
 * @param {number} letras
 * @returns {string}
 */
export function recortar(texto, letras) {
  return texto.length > letras ? `${prefijoDelRecorte(texto, letras).trimEnd()}…` : texto;
}

/**
 * @param {string} texto
 * @param {number} letras
 * @returns {string}
 */
export function recortarEnPalabras(texto, letras) {
  if (texto.length <= letras) {
    return texto;
  }
  const cabe = prefijoDelRecorte(texto, letras);
  const espacio = /\s\S*$/.exec(cabe)?.index ?? -1;
  const entero = /\s/.test(/** @type {string} */ (texto[letras - 1])) || espacio <= 0 ? cabe : cabe.slice(0, espacio);
  return `${entero.replace(/[\s,;:.]+$/, '')}…`;
}

/**
 * @param {Date} [ahora]
 * @returns {string}
 */
export function fechaLocalDeHoy(ahora = new Date()) {
  /** @param {number} valor */
  const dosCifras = (valor) => String(valor).padStart(2, '0');
  return `${ahora.getFullYear()}-${dosCifras(ahora.getMonth() + 1)}-${dosCifras(ahora.getDate())}`;
}

/**
 * @param {string} texto
 * @returns {number}
 */
export function contarLetras(texto) {
  let letras = 0;
  for (const _ of texto.matchAll(LETRA)) {
    letras += 1;
  }
  return letras;
}

/**
 * @param {string | null | undefined} texto
 * @returns {string}
 */
export function normalizarTexto(texto) {
  return (texto ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * @param {string | null | undefined} texto
 * @returns {string}
 */
export function comparable(texto) {
  return (texto ?? '').toLowerCase().normalize('NFD').replace(MARCAS_DIACRITICAS, '').replace(SEPARADORES, ' ').trim();
}

/**
 * @template {{ titulo: string }} Elemento
 * @param {Elemento[]} lista
 * @param {(elemento: Elemento) => string} [tituloDe]
 * @returns {Elemento[]}
 */
export function ordenarPorTitulo(lista, tituloDe = (elemento) => elemento.titulo) {
  return [...lista].sort((a, b) => ORDEN_ALFABETICO.compare(tituloDe(a), tituloDe(b)));
}

/**
 * @param {string} titulo
 * @param {string} palabra
 * @returns {boolean}
 */
export function contienePalabra(titulo, palabra) {
  return comparable(titulo).includes(comparable(palabra));
}
