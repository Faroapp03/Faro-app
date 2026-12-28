import { crear } from '../dom.js';
import { direccionDeLaBandera } from './banderas.js';

export const DECIMAS_DE_PORCENTAJE = 1000;

export const ORDEN_DE_DIBUJO = Object.freeze({ resto: 0, esp: 1, ue: 2, cat: 3 });

/**
 * @param {import('./dibujo.js').Punto} a
 * @param {import('./dibujo.js').Punto} b
 * @param {number[]} ocultos
 * @returns {boolean}
 */
export function seUnen(a, b, ocultos) {
  return !ocultos.some((anio) => anio > a.anio && anio < b.anio);
}

/**
 * @param {import('./dibujo.js').Serie[]} series
 * @returns {(papel: import('./dibujo.js').Papel, anio: number, valor: number) => 'encima' | 'debajo'}
 */
export function ladoDeLasCifras(series) {
  const valorDe = (/** @type {import('./dibujo.js').Papel} */ papel, /** @type {number} */ anio) =>
    series.find((serie) => serie.papel === papel && !serie.protagonista)?.puntos.find((p) => p.anio === anio)?.valor;
  return (papel, anio, valor) => {
    const otra = valorDe(papel === 'cat' ? 'ue' : 'cat', anio);
    if (otra === undefined) {
      return papel === 'ue' && !series.some((serie) => serie.protagonista) ? 'debajo' : 'encima';
    }
    return valor >= otra ? 'encima' : 'debajo';
  };
}

/**
 * @param {string | null} codigo
 * @param {{ delJuego?: boolean }} [opciones]
 * @returns {HTMLImageElement | null}
 */
export function bandera(codigo, opciones) {
  const src = direccionDeLaBandera(codigo, opciones);
  if (!src) {
    return null;
  }
  return crear('img', {
    className: 'idioma-bandera',
    src,
    alt: '',
    width: 24,
    height: 16,
  });
}
