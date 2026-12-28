const ESPACIO_FIJO = '\u00a0';
const MENOS = '−';
const POR = '×';
const MAX_DECIMALES = 6;
const DECIMALES_POR_DEFECTO = 1;

/**
 * @param {number} valor
 */
function decimalesDe(valor) {
  const [, decimales = ''] = String(valor).split('.');
  return Math.min(decimales.length, MAX_DECIMALES);
}

/**
 * @param {number} valor
 * @param {number} [decimales]
 * @returns {number}
 */
export function redondear(valor, decimales = DECIMALES_POR_DEFECTO) {
  const absoluto = Math.abs(valor);
  const escrito = String(absoluto);
  const desplazado = escrito.includes('e') ? absoluto * 10 ** decimales : Number(`${escrito}e${decimales}`);
  const redondeado = Math.round(desplazado) / 10 ** decimales;
  return valor < 0 ? -redondeado : redondeado;
}

/**
 * @param {number} cifra
 * @param {number} referencia
 * @returns {number}
 */
export function resta(cifra, referencia) {
  const escala = 10 ** Math.max(decimalesDe(cifra), decimalesDe(referencia));
  return (Math.round(cifra * escala) - Math.round(referencia * escala)) / escala;
}

/**
 * @param {number} valor
 * @param {number} [decimales]
 * @returns {string}
 */
export function numeroEscrito(valor, decimales = DECIMALES_POR_DEFECTO) {
  return redondear(valor, decimales).toFixed(decimales).replace('.', ',');
}

/**
 * @param {number} valor
 * @param {number} [decimales]
 * @returns {string}
 */
export function porcentajeEscrito(valor, decimales = DECIMALES_POR_DEFECTO) {
  return `${numeroEscrito(valor, decimales)}${ESPACIO_FIJO}%`;
}

/**
 * @param {number} cifra
 * @param {number} referencia
 * @returns {string}
 */
export function distanciaEscrita(cifra, referencia) {
  const diferencia = redondear(resta(cifra, referencia), DECIMALES_POR_DEFECTO);
  return `${diferencia < 0 ? MENOS : ''}${numeroEscrito(Math.abs(diferencia))}`;
}

/**
 * @param {number} cifra
 * @param {number} referencia
 * @returns {number | null}
 */
export function veces(cifra, referencia) {
  return referencia > 0 ? cifra / referencia : null;
}

/**
 * @param {number} cifra
 * @param {number} referencia
 * @returns {string | null}
 */
export function vecesEscritas(cifra, referencia) {
  const cociente = veces(cifra, referencia);
  return cociente === null ? null : `${POR}${numeroEscrito(cociente)}`;
}
