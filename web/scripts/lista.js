// Generado desde src/comun/lista.js; no editar esta copia.
/** @typedef {'es' | 'ca'} Idioma */

const CONJUNCION = { es: 'y', ca: 'i' };
const EMPIEZA_POR_I = /^h?[ií]/iu;
const DIPTONGO_CON_HACHE = /^h[ií][aeouáéóú]/iu;

/**
 * @param {readonly string[]} partes
 * @param {Idioma} [idioma]
 */
export function lista(partes, idioma = 'es') {
  const ultima = partes.at(-1);
  if (partes.length <= 1 || ultima === undefined) {
    return partes.join('');
  }
  const suenaI = EMPIEZA_POR_I.test(ultima) && !DIPTONGO_CON_HACHE.test(ultima);
  const conjuncion = idioma === 'es' && suenaI ? 'e' : CONJUNCION[idioma];
  return `${partes.slice(0, -1).join(', ')} ${conjuncion} ${ultima}`;
}
