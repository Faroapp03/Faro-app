// Generado desde src/administracion/retirada-datos.js; no editar esta copia.
/**
 * @typedef {'activada'|'vuelta-a-sombra'} CambioRetiradaDatos
 * @typedef {Readonly<{cambio:CambioRetiradaDatos,decisiones:number,en:string}>} RetiradaDatos
 * @typedef {Readonly<{retiradas:number,cursos:number,en:string}>} RetiradaAmpliaDatos
 */

import { entero, exigir, instante, objeto, unoDe } from './lectura-estricta.js';

/** @type {readonly CambioRetiradaDatos[]} */
export const CAMBIOS_RETIRADA = ['activada', 'vuelta-a-sombra'];

/** @param {unknown} entrada @returns {RetiradaDatos} */
export function leerRetirada(entrada) {
  const valor = objeto(entrada, ['cambio', 'decisiones', 'en']);
  return Object.freeze({
    cambio: unoDe(valor.cambio, CAMBIOS_RETIRADA),
    decisiones: entero(valor.decisiones),
    en: instante(valor.en),
  });
}

/** @param {unknown} entrada @returns {RetiradaAmpliaDatos} */
export function leerRetiradaAmplia(entrada) {
  const valor = objeto(entrada, ['retiradas', 'cursos', 'en']);
  const retiradas = entero(valor.retiradas);
  const cursos = entero(valor.cursos);
  exigir(retiradas > 0 && retiradas <= cursos);
  return Object.freeze({ retiradas, cursos, en: instante(valor.en) });
}
