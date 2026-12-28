export const FORMATO = /^(PART|PROF)(-[0-9A-HJKMNP-TV-Z]{4}){7}$/;
const LARGO_DEL_PREFIJO = 4;
const SIMBOLOS_POR_GRUPO = 4;

/**
 * @param {string} tecleado
 * @returns {string}
 */
export function normalizarCodigo(tecleado) {
  const limpio = tecleado.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const prefijo = limpio.slice(0, LARGO_DEL_PREFIJO).replace(/0/g, 'O');
  const resto = limpio.slice(LARGO_DEL_PREFIJO).replace(/O/g, '0').replace(/[IL]/g, '1');
  const grupos = [];
  for (let i = 0; i < resto.length; i += SIMBOLOS_POR_GRUPO) {
    grupos.push(resto.slice(i, i + SIMBOLOS_POR_GRUPO));
  }
  return [prefijo, ...grupos].join('-');
}
