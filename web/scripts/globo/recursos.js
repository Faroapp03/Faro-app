import { MS_POR_SEGUNDO } from '../tiempo.js';
import { leerFronteras } from './fronteras.js';
import { SinWebgl } from './webgl.js';

const RECURSOS = Object.freeze({
  raiz: new URL('../../', import.meta.url),
  fronteras: new URL('../../recursos/globo/fronteras.json', import.meta.url),
  tierra: new URL('../../recursos/globo/tierra.jpg', import.meta.url),
});
const DENSIDAD_MAXIMA = 2;
const SEGUNDOS_DE_CARGA = 30;
const PLAZO_DE_CARGA_MS = SEGUNDOS_DE_CARGA * MS_POR_SEGUNDO;
const CIFRAS_DEL_COLOR_CORTO = 3;
const BASE_HEXADECIMAL = 16;
const MAXIMO_DEL_CANAL = 255;

/** @param {unknown} error @returns {boolean} */
function esFueraDePlazo(error) {
  return error instanceof DOMException && error.name === 'TimeoutError';
}
const COLORES = Object.freeze({
  espacio: '--globo-espacio',
  mar: '--globo-mar',
  frontera: '--globo-frontera',
  resalte: '--globo-resalte',
  resalteFilete: '--globo-resalte-filete',
  marca: '--globo-marca',
  marcaFilete: '--globo-marca-filete',
  estrella: '--globo-estrella',
});

export class RecursoSinCargar extends Error {
  /** @override */
  name = 'RecursoSinCargar';
}

/**
 * @param {string} texto
 * @returns {[number, number, number] | null}
 */
export function colorDeToken(texto) {
  const hexadecimal = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(texto.trim())?.[1];
  if (!hexadecimal) {
    return null;
  }
  const largo = hexadecimal.length === CIFRAS_DEL_COLOR_CORTO ? 1 : 2;
  const canal = (/** @type {number} */ posicion) => {
    const parte = hexadecimal.slice(posicion * largo, posicion * largo + largo);
    return Number.parseInt(largo === 1 ? parte + parte : parte, BASE_HEXADECIMAL) / MAXIMO_DEL_CANAL;
  };
  return [canal(0), canal(1), canal(2)];
}

/**
 * @param {HTMLElement} raiz
 * @returns {import('./pintor.js').Colores}
 */
export function coloresDe(raiz) {
  const estilo = getComputedStyle(raiz);
  const leer = (/** @type {string} */ variable) => {
    const color = colorDeToken(estilo.getPropertyValue(variable));
    if (!color) {
      throw new SinWebgl(`falta el color ${variable} en tokens.css`);
    }
    return color;
  };
  return {
    espacio: leer(COLORES.espacio),
    mar: leer(COLORES.mar),
    frontera: leer(COLORES.frontera),
    resalte: leer(COLORES.resalte),
    resalteFilete: leer(COLORES.resalteFilete),
    marca: leer(COLORES.marca),
    marcaFilete: leer(COLORES.marcaFilete),
    estrella: leer(COLORES.estrella),
  };
}

/**
 * @returns {Promise<import('./fronteras.js').Fronteras>}
 */
export async function cargarFronteras() {
  /** @type {unknown} */
  let valor;
  try {
    const signal = AbortSignal.timeout(PLAZO_DE_CARGA_MS);
    const respuesta = await fetch(RECURSOS.fronteras, { mode: 'same-origin', signal });
    if (!respuesta.ok) {
      throw new RecursoSinCargar(`fronteras.json: ${respuesta.status}`);
    }
    valor = await respuesta.json();
  } catch (error) {
    if (error instanceof TypeError || error instanceof SyntaxError || esFueraDePlazo(error)) {
      throw new RecursoSinCargar('fronteras.json no ha llegado', { cause: error });
    }
    throw error;
  }
  return leerFronteras(valor);
}

/**
 * @param {URL} direccion
 * @param {string} nombre
 * @returns {Promise<HTMLImageElement>}
 */
async function cargarImagen(direccion, nombre) {
  const imagen = new Image();
  imagen.decoding = 'async';
  imagen.src = direccion.href;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let plazo;
  const vencido = new Promise((_, rechazar) => {
    plazo = setTimeout(() => rechazar(new RecursoSinCargar(`${nombre} no ha llegado a tiempo`)), PLAZO_DE_CARGA_MS);
  });
  try {
    await Promise.race([imagen.decode(), vencido]);
  } finally {
    clearTimeout(plazo);
  }
  return imagen;
}

/**
 * @returns {Promise<HTMLImageElement>}
 */
export function cargarTierra() {
  return cargarImagen(RECURSOS.tierra, 'la imagen de la Tierra');
}

/**
 * @param {ReadonlyMap<string, string>} direcciones
 * @returns {Promise<Map<string, HTMLImageElement>>}
 */
export async function cargarBanderas(direcciones) {
  const cargadas = await Promise.allSettled(
    [...direcciones].map(async ([codigo, direccion]) => {
      const imagen = await cargarImagen(new URL(direccion, RECURSOS.raiz), `la bandera de ${codigo}`);
      return /** @type {const} */ ([codigo, imagen]);
    }),
  );
  return new Map(cargadas.flatMap((una) => (una.status === 'fulfilled' ? [una.value] : [])));
}

/**
 * @param {HTMLCanvasElement} lienzo
 */
export function ajustarLienzo(lienzo) {
  const densidad = Math.min(DENSIDAD_MAXIMA, window.devicePixelRatio || 1);
  lienzo.width = Math.max(1, Math.round(lienzo.clientWidth * densidad));
  lienzo.height = Math.max(1, Math.round(lienzo.clientHeight * densidad));
}
