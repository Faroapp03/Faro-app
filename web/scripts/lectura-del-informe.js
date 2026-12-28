const BLOQUES = new Set([
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DETAILS',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'SECTION',
  'UL',
]);
const TITULOS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const CONTROLES = new Set([
  'BUTTON',
  'INPUT',
  'NOSCRIPT',
  'SCRIPT',
  'SELECT',
  'STYLE',
  'SUMMARY',
  'TEMPLATE',
  'TEXTAREA',
]);
const INTERFAZ = '.cierre, .salto, [popover], [role="tooltip"]';
const ESPACIO_ANTES_DE_CIERRE = /\s+([.,;:!?)»])/g;
const ESPACIO_TRAS_APERTURA = /([(«])\s+/g;
const SEPARADOR_DE_CELDAS = '; ';

/**
 * @typedef {{ texto: string, idioma: string, titulo: boolean }} Fragmento
 */
/**
 * @typedef {{ fragmentos: Fragmento[], partes: string[], idioma: string, titulo: boolean }} Lectura
 */

/**
 * @param {string[]} partes
 * @returns {string}
 */
function unir(partes) {
  return partes
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(ESPACIO_ANTES_DE_CIERRE, '$1')
    .replace(ESPACIO_TRAS_APERTURA, '$1')
    .trim();
}

/**
 * @param {Lectura} lectura
 * @param {string} idioma
 * @param {boolean} [titulo]
 */
function cerrar(lectura, idioma, titulo = false) {
  const texto = unir(lectura.partes);
  if (texto) {
    lectura.fragmentos.push({ texto, idioma: lectura.idioma, titulo: lectura.titulo });
  }
  lectura.partes = [];
  lectura.idioma = idioma;
  lectura.titulo = titulo;
}

/**
 * @param {Element} elemento
 * @returns {boolean}
 */
function seOmite(elemento) {
  return (
    CONTROLES.has(elemento.tagName) ||
    elemento.hasAttribute('hidden') ||
    elemento.getAttribute('aria-hidden') === 'true' ||
    elemento.matches(INTERFAZ)
  );
}

/**
 * @param {Element} elemento
 * @returns {string | null}
 */
function textoDeImagen(elemento) {
  if (elemento.tagName === 'IMG') {
    return elemento.getAttribute('alt') ?? '';
  }
  if (elemento.getAttribute('role') === 'img') {
    return elemento.getAttribute('aria-label') ?? '';
  }
  if (elemento.tagName.toLowerCase() === 'svg') {
    return '';
  }
  return null;
}

/**
 * @param {Element} tabla
 * @param {Lectura} lectura
 */
function leerTabla(tabla, lectura) {
  const encabezados = [...tabla.querySelectorAll('thead th')].map((celda) => textoDe(celda));
  const titulo = tabla.querySelector('caption');
  if (titulo && !seOmite(titulo)) {
    cerrar(lectura, lectura.idioma, true);
    lectura.partes.push(textoDe(titulo));
  }
  for (const fila of tabla.querySelectorAll('tbody tr')) {
    if (seOmite(fila)) {
      continue;
    }
    cerrar(lectura, lectura.idioma);
    const celdas = [...fila.querySelectorAll('th, td')].map((celda, i) =>
      encabezados[i] ? `${encabezados[i]}: ${textoDe(celda)}` : textoDe(celda),
    );
    lectura.partes.push(celdas.join(SEPARADOR_DE_CELDAS));
  }
  cerrar(lectura, lectura.idioma);
}

/**
 * @param {Node} nodo
 * @param {Lectura} lectura
 */
function leerNodo(nodo, lectura) {
  if (nodo instanceof Text) {
    lectura.partes.push(nodo.textContent ?? '');
    return;
  }
  if (!(nodo instanceof Element) || seOmite(nodo)) {
    return;
  }
  const imagen = textoDeImagen(nodo);
  if (imagen !== null) {
    lectura.partes.push(imagen);
    return;
  }
  if (nodo.tagName === 'TABLE') {
    leerTabla(nodo, lectura);
    return;
  }
  if (!BLOQUES.has(nodo.tagName)) {
    for (const hijo of nodo.childNodes) {
      leerNodo(hijo, lectura);
    }
    return;
  }
  const deFuera = lectura.idioma;
  cerrar(lectura, nodo.getAttribute('lang') || deFuera, TITULOS.has(nodo.tagName));
  for (const hijo of nodo.childNodes) {
    leerNodo(hijo, lectura);
  }
  cerrar(lectura, deFuera);
}

/**
 * @param {Element} elemento
 * @returns {string}
 */
function textoDe(elemento) {
  return unir(fragmentosDe(elemento).map(({ texto }) => texto));
}

/**
 * @param {Element} raiz
 * @returns {HTMLElement | null}
 */
export function informeDe(raiz) {
  const informe = raiz.querySelector('[data-titulo-pdf]') ?? raiz.closest('[data-titulo-pdf]');
  return informe instanceof HTMLElement ? informe : null;
}

/**
 * @param {Element} elemento
 * @returns {Fragmento[]}
 */
export function fragmentosDe(elemento) {
  const idioma = elemento.closest('[lang]')?.getAttribute('lang') ?? '';
  /** @type {Lectura} */
  const lectura = { fragmentos: [], partes: [], idioma, titulo: false };
  for (const hijo of elemento.childNodes) {
    leerNodo(hijo, lectura);
  }
  cerrar(lectura, idioma);
  return lectura.fragmentos;
}

/**
 * @param {readonly Fragmento[]} fragmentos
 * @returns {string}
 */
export function comoTexto(fragmentos) {
  const lineas = fragmentos.map(({ texto, titulo }, i) => (titulo && i > 0 ? `\n${texto}` : texto));
  return `${lineas.join('\n')}\n`;
}
