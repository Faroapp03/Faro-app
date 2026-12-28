// Generado desde src/comun/texto-buscable.js; no editar esta copia.
/**
 * @param {string} texto
 * @returns {string}
 */
export function textoBuscable(texto) {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/’/gu, "'");
}
