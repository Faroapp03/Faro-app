import { prepararCompartir } from './compartir-informe.js';
import { prepararEscucha } from './escuchar-informe.js';
import { escribir } from './idioma.js';
import { prepararFuentes } from './informe-fuentes.js';
import { prepararImpresion } from './pdf/impresion.js';
import { traducible } from './textos.js';

const MEDIDAS_DEL_MOTOR = Object.freeze([
  { atributo: 'data-peso', propiedad: '--peso', unidad: '' },
  { atributo: 'data-ancho', propiedad: '--ancho', unidad: '%' },
  { atributo: 'data-valor', propiedad: '--valor', unidad: '' },
]);
const VALOR_NUMERICO = /^\d+(\.\d+)?$/;
/**
 * @type {AbortController | null}
 */
let escuchasAnteriores = null;

/** @param {HTMLElement} raiz */
function aplicarMedidas(raiz) {
  for (const { atributo, propiedad, unidad } of MEDIDAS_DEL_MOTOR) {
    for (const elemento of raiz.querySelectorAll(`[${atributo}]`)) {
      const valor = elemento.getAttribute(atributo) ?? '';
      if (!(elemento instanceof HTMLElement || elemento instanceof SVGElement)) {
        continue;
      }
      if (VALOR_NUMERICO.test(valor)) {
        elemento.style.setProperty(propiedad, `${valor}${unidad}`);
      }
    }
  }
}

/**
 * @param {HTMLElement} raiz
 * @param {(() => void) | undefined} alBorrar
 * @param {AbortSignal} signal
 */
function prepararBotones(raiz, alBorrar, signal) {
  /** @type {HTMLElement | null} */
  const estado = raiz.querySelector('#estado');
  const borrar = () => {
    if (alBorrar) {
      alBorrar();
    } else if (estado) {
      escribir(estado, traducible('informe-ejemplo.no-guarda'));
    }
  };
  raiz.querySelector('#imprimir')?.addEventListener('click', () => window.print(), { signal });
  raiz.querySelector('#borrar')?.addEventListener('click', borrar, { signal });
}

/**
 * @param {HTMLElement} raiz
 * @param {{ alBorrar?: () => void }} [opciones]
 * @returns {void}
 */
export function prepararInforme(raiz, { alBorrar } = {}) {
  escuchasAnteriores?.abort();
  escuchasAnteriores = new AbortController();
  const { signal } = escuchasAnteriores;
  aplicarMedidas(raiz);
  prepararImpresion(raiz, signal);
  prepararBotones(raiz, alBorrar, signal);
  prepararFuentes(raiz, signal);
  prepararCompartir(raiz, signal);
  prepararEscucha(raiz, signal);
}

/**
 * @returns {void}
 */
export function retirarInforme() {
  escuchasAnteriores?.abort();
  escuchasAnteriores = null;
}
