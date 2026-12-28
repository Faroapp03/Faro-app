import { crear } from '../dom.js';
import { escribir } from '../idioma.js';
import { traducible } from '../textos.js';

/**
 * @import { Naturaleza } from './datos.js'
 * @import { Parte } from '../textos.js'
 * @typedef {string} Apartado
 */

/**
 * @template {keyof HTMLElementTagNameMap} Etiqueta
 * @param {Etiqueta} etiqueta
 * @param {Partial<HTMLElementTagNameMap[Etiqueta]>} propiedades
 * @param {Parte} parte
 * @returns {HTMLElementTagNameMap[Etiqueta]}
 */
export function conTexto(etiqueta, propiedades, parte) {
  return escribir(crear(etiqueta, propiedades), parte);
}

/**
 * @param {Naturaleza} naturaleza
 * @returns {HTMLSpanElement}
 */
export function marcaDeNaturaleza(naturaleza) {
  const punto = crear('span', { textContent: '●' });
  punto.setAttribute('aria-hidden', 'true');
  return crear(
    'span',
    { className: `dg-tipo dg-tipo--${naturaleza}` },
    punto,
    ' ',
    conTexto('span', {}, traducible(`datos-globales.naturaleza.${naturaleza}`)),
  );
}

/**
 * @returns {HTMLSpanElement}
 */
export function circuloDeOpinion() {
  const circulo = crear('span', { textContent: '○' });
  circulo.setAttribute('aria-hidden', 'true');
  return circulo;
}

/**
 * @returns {HTMLSpanElement}
 */
export function marcaDeOpinion() {
  return crear(
    'span',
    { className: 'dg-opinion' },
    circuloDeOpinion(),
    ' ',
    conTexto('span', {}, traducible('datos-globales.naturaleza.opinion')),
  );
}

/**
 * @param {Parte | HTMLElement} valor
 * @returns {valor is HTMLElement}
 */
function esElemento(valor) {
  return typeof valor === 'object' && valor !== null && 'tagName' in valor;
}

/**
 * @param {[Apartado, Parte | HTMLElement][]} apartados
 * @returns {HTMLDetailsElement}
 */
export function fichaTecnica(apartados) {
  const pares = apartados.map(([apartado, valor]) =>
    crear(
      'div',
      {},
      conTexto('dt', {}, traducible(`datos-globales.ficha.${apartado}`)),
      esElemento(valor) ? crear('dd', {}, valor) : conTexto('dd', {}, valor),
    ),
  );
  return crear(
    'details',
    { className: 'dg-ficha' },
    conTexto('summary', {}, traducible('datos-globales.ficha.resumen')),
    crear('dl', {}, ...pares),
  );
}
