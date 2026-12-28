import { crear } from '../dom.js';
import { alCambiarIdioma } from '../idioma.js';

export const ANCHO_SIN_MEDIDA = 640;

/**
 * @param {(ancho: number) => SVGElement} dibujar
 * @param {{ signal?: AbortSignal }} [opciones]
 * @returns {{ nodo: HTMLElement, redibujar: () => void }}
 */
export function grafico(dibujar, { signal } = {}) {
  const nodo = crear('div', { className: 'dg-g' });
  let ultimo = 0;
  let pendiente = false;
  const pintar = (/** @type {boolean} */ siempre) => {
    const medido = Math.floor(nodo.clientWidth || 0);
    const ancho = medido > 0 ? medido : ANCHO_SIN_MEDIDA;
    if (siempre || ancho !== ultimo) {
      ultimo = ancho;
      nodo.replaceChildren(dibujar(ancho));
    }
  };
  pintar(true);
  if (typeof ResizeObserver === 'function') {
    const observador = new ResizeObserver(() => {
      if (!pendiente) {
        pendiente = true;
        requestAnimationFrame(() => {
          pendiente = false;
          pintar(false);
        });
      }
    });
    observador.observe(nodo);
    signal?.addEventListener('abort', () => observador.disconnect(), { once: true });
  }
  alCambiarIdioma(() => pintar(true), signal ? { signal } : {});
  return { nodo, redibujar: () => pintar(true) };
}
