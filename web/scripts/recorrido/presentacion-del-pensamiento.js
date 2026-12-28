import { crear } from '../dom.js';
import { escribir } from '../idioma.js';

/** @import { Parte } from '../textos.js' */

/** @param {string} className */
function adorno(className) {
  const elemento = crear('span', { className });
  elemento.setAttribute('aria-hidden', 'true');
  return elemento;
}

/**
 * @param {HTMLElement} bloque
 * @param {boolean} plegado
 */
export function plegarPensamiento(bloque, plegado) {
  bloque.toggleAttribute('data-plegado', plegado);
  bloque.querySelector('.rc-pensamiento-cabeza')?.setAttribute('aria-expanded', String(!plegado));
}

/**
 * @param {Parte} texto
 * @returns {HTMLLIElement}
 */
export function pasoDelPensamiento(texto) {
  const paso = crear(
    'li',
    {},
    adorno('rc-pensamiento-marca'),
    crear(
      'div',
      { className: 'rc-pensamiento-linea-del-paso' },
      escribir(crear('span', { className: 'rc-pensamiento-texto' }), texto),
      adorno('rc-pensamiento-progreso'),
    ),
  );
  paso.dataset.estado = 'en-curso';
  return paso;
}

/** @param {HTMLElement} lista */
export function terminarElPaso(lista) {
  const paso = /** @type {HTMLElement | null} */ (lista.lastElementChild);
  if (!paso) {
    return;
  }
  paso.dataset.estado = 'hecho';
  const marca = paso.querySelector('.rc-pensamiento-marca');
  if (marca) {
    marca.textContent = '✓';
  }
}
