/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compararPorCodigo(a, b) {
  return Number(a > b) - Number(a < b);
}
