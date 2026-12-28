import './sitio.js';
import { construirOrigen } from './origen-datos-hojas.js';

const AIRE = 10;

/** @import { Bloque } from './origen-datos-hojas.js' */

/** @param {Element[]} piezas */
function grupos(piezas) {
  /** @type {Element[][]} */
  const lista = [];
  /** @type {Element[]} */
  let actual = [];
  for (const pieza of piezas) {
    actual.push(pieza);
    if (!/^H[1-6]$/u.test(pieza.tagName) && !pieza.hasAttribute('data-con-el-siguiente')) {
      lista.push(actual);
      actual = [];
    }
  }
  return actual.length ? [...lista, actual] : lista;
}

/** @param {HTMLElement} hoja @returns {HTMLElement} */
const cuerpoDe = (hoja) => /** @type {HTMLElement} */ (hoja.querySelector('.origen-datos-cuerpo'));

/** @param {HTMLElement} hoja */
function seSale(hoja) {
  const ultimo = cuerpoDe(hoja).lastElementChild;
  const pie = hoja.querySelector('.origen-datos-pie');
  return Boolean(ultimo && pie && ultimo.getBoundingClientRect().bottom + AIRE > pie.getBoundingClientRect().top);
}

/**
 * @param {HTMLElement} documento
 * @param {Bloque[]} bloques
 * @param {(nombre: string) => HTMLElement} nuevaHoja
 */
async function repartir(documento, bloques, nuevaHoja) {
  await document.fonts.ready;
  const medida = document.createElement('div');
  medida.className = 'origen-datos-medida';
  medida.setAttribute('aria-hidden', 'true');
  documento.after(medida);
  /** @type {HTMLElement[]} */
  const hojas = [];
  const abrir = (/** @type {string} */ nombre) => {
    const hoja = nuevaHoja(nombre);
    medida.append(hoja);
    hojas.push(hoja);
    return hoja;
  };
  for (const { nombre, piezas } of bloques) {
    let hoja = abrir(nombre);
    for (const grupo of grupos(piezas)) {
      const habia = cuerpoDe(hoja).childElementCount;
      cuerpoDe(hoja).append(...grupo);
      if (habia && seSale(hoja)) {
        hoja = abrir(nombre);
        cuerpoDe(hoja).append(...grupo);
      }
    }
  }
  hojas.forEach((hoja, indice) => {
    const folio = hoja.querySelector('.origen-datos-folio');
    if (folio) {
      folio.textContent = `${indice + 1} / ${hojas.length}`;
    }
  });
  documento.replaceChildren(...hojas);
  medida.remove();
}

/** @returns {HTMLElement | null} */
function informeQueLaAbrio() {
  try {
    const informe = window.opener?.document?.querySelector('.informe-breve');
    return informe instanceof window.opener.HTMLElement
      ? /** @type {HTMLElement} */ (document.importNode(informe, true))
      : null;
  } catch {
    return null;
  }
}

const pagina = document.querySelector('main[data-origen-datos]');
const informe = informeQueLaAbrio();
if (pagina instanceof HTMLElement && informe) {
  const { idioma, titulo, bloques, nuevaHoja } = construirOrigen(informe);
  pagina.lang = idioma;
  const documento = pagina.querySelector('[data-origen-documento]');
  if (documento instanceof HTMLElement) {
    await repartir(documento, bloques, nuevaHoja);
  }
  pagina.querySelector('[data-origen-sin-informe]')?.setAttribute('hidden', '');
  pagina.querySelector('[data-origen-acciones]')?.removeAttribute('hidden');
  /** @type {string | null} */
  let tituloDeLaPagina = null;
  window.addEventListener('beforeprint', () => {
    tituloDeLaPagina = document.title;
    document.title = titulo;
  });
  window.addEventListener('afterprint', () => {
    document.title = tituloDeLaPagina ?? document.title;
  });
  pagina.querySelector('#imprimir')?.addEventListener('click', () => window.print());
}
