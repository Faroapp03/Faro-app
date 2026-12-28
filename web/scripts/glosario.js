import './sitio.js';
import { crear, pulsaFuera } from './dom.js';
import { alCambiarIdioma, escribirAtributo } from './idioma.js';
import { idiomaActual, traducible } from './textos.js';

const SVG = 'http://www.w3.org/2000/svg';
const TITULO_FICHA = 'glosario-ficha-termino';

/**
 * @param {Element} entrada
 * @returns {string}
 */
function terminoDe(entrada) {
  return (entrada.querySelector('dt')?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * @param {readonly Element[]} entradas
 * @param {string} idioma
 * @returns {Element[]}
 */
export function enOrdenAlfabetico(entradas, idioma) {
  const comparar = new Intl.Collator(idioma, { sensitivity: 'base', ignorePunctuation: false }).compare;
  return [...entradas].sort((una, otra) => comparar(terminoDe(una), terminoDe(otra)));
}

export function ordenarGlosario() {
  for (const lista of document.querySelectorAll('[data-glosario]')) {
    const entradas = [...lista.children];
    const ordenadas = enOrdenAlfabetico(entradas, idiomaActual());
    if (ordenadas.some((entrada, posicion) => entrada !== entradas[posicion])) {
      lista.replaceChildren(...ordenadas);
    }
  }
}

ordenarGlosario();
alCambiarIdioma(ordenarGlosario);

/** @returns {SVGSVGElement} */
function aspa() {
  const dibujo = document.createElementNS(SVG, 'svg');
  dibujo.setAttribute('viewBox', '0 0 24 24');
  dibujo.setAttribute('aria-hidden', 'true');
  const trazo = document.createElementNS(SVG, 'path');
  trazo.setAttribute('d', 'M6 6l12 12M18 6 6 18');
  dibujo.append(trazo);
  return dibujo;
}

/**
 * @param {HTMLElement} donde
 * @returns {{ ficha: HTMLDialogElement, lista: HTMLElement }}
 */
function crearFicha(donde) {
  const cerrar = crear('button', { type: 'button', className: 'glosario-ficha-cerrar' }, aspa());
  escribirAtributo(cerrar, 'aria-label', traducible('comun.cerrar'));
  const lista = crear('dl', { className: 'glosario' });
  const ficha = crear('dialog', { className: 'glosario-ficha' }, cerrar, lista);
  ficha.setAttribute('aria-labelledby', TITULO_FICHA);
  cerrar.addEventListener('click', () => ficha.close());
  ficha.addEventListener('click', (evento) => {
    if (pulsaFuera(ficha, evento)) {
      ficha.close();
    }
  });
  donde.append(ficha);
  return { ficha, lista };
}

function prepararFichas() {
  const guia = document.querySelector('.guia-ia');
  if (!(guia instanceof HTMLElement) || typeof HTMLDialogElement !== 'function') {
    return;
  }
  /** @type {{ ficha: HTMLDialogElement, lista: HTMLElement } | null} */
  let partes = null;
  guia.addEventListener('click', (evento) => {
    const enlace = evento.target instanceof Element ? evento.target.closest('a[href^="#termino-"]') : null;
    const aparte = evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey;
    if (!enlace || aparte || enlace.closest('[data-glosario], .glosario-ficha')) {
      return;
    }
    const entrada = document.getElementById(decodeURIComponent(enlace.getAttribute('href')?.slice(1) ?? ''));
    if (!entrada?.matches('.glosario-entrada')) {
      return;
    }
    evento.preventDefault();
    partes ??= crearFicha(guia);
    const copia = /** @type {HTMLElement} */ (entrada.cloneNode(true));
    copia.removeAttribute('id');
    copia.querySelector('dt')?.setAttribute('id', TITULO_FICHA);
    partes.lista.replaceChildren(copia);
    partes.ficha.showModal();
  });
}

prepararFichas();
