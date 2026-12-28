// Generado desde src/comun/tiempo.ts; no editar esta copia.
export const MS_POR_SEGUNDO = 1000;

export const MS_POR_MINUTO = 60 * MS_POR_SEGUNDO;

export const SEGUNDOS_POR_DIA = 24 * 60 * 60;

export const MS_POR_DIA = SEGUNDOS_POR_DIA * MS_POR_SEGUNDO;

const LONGITUD_DIA_ISO = 10;

/**
 * @param {number} instante
 * @returns {string}
 */
export function diaUtc(instante) {
  return new Date(instante).toISOString().slice(0, LONGITUD_DIA_ISO);
}

/**
 * @param {number} [ahora]
 * @returns {string}
 */
export function hoyUtc(ahora = Date.now()) {
  return diaUtc(ahora);
}

const DIA_ISO = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * @param {unknown} valor
 * @returns {boolean}
 */
export function esDiaReal(valor) {
  if (typeof valor !== 'string' || !DIA_ISO.test(valor)) {
    return false;
  }
  const instante = Date.parse(`${valor}T00:00:00Z`);
  return Number.isFinite(instante) && diaUtc(instante) === valor;
}
