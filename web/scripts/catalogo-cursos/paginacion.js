import { crear } from '../dom.js';
import { escribirAtributo } from '../idioma.js';
import { marcarPasos, pasoDePagina } from '../pasos-de-pagina.js';
import { traducible } from '../textos.js';

export const POR_PAGINA = 5;
const CLAVE_PAGINA = 'catalogo.pagina';
const ESTRECHA = '(max-width: 560px)';
const RADIO = Object.freeze({ estrecha: 1, ancha: 2 });

/**
 * @param {number} total
 * @param {number} actual
 * @param {number} radio
 * @returns {(number | null)[]}
 */
export function ventana(total, actual, radio) {
  const vistas = new Set([0, total - 1]);
  for (let pagina = actual - radio; pagina <= actual + radio; pagina += 1) {
    if (pagina >= 0 && pagina < total) {
      vistas.add(pagina);
    }
  }
  const orden = [...vistas].sort((una, otra) => una - otra);
  return orden.flatMap((pagina, posicion) => {
    const previa = orden[posicion - 1];
    if (previa === undefined || pagina - previa === 1) {
      return [pagina];
    }
    return pagina - previa === 2 ? [previa + 1, pagina] : [null, pagina];
  });
}

/**
 * @param {{ panel: HTMLElement, lista: HTMLElement }} piezas
 * @param {{ pagina: number, paginas: number, ir: (pagina: number) => void }} estado
 */
export function pintarPaginas({ panel, lista }, { pagina: actual, paginas: total, ir }) {
  panel.hidden = total < 2;
  if (total < 2) {
    lista.replaceChildren();
    return;
  }
  const radio = (globalThis.matchMedia?.(ESTRECHA).matches ?? false) ? RADIO.estrecha : RADIO.ancha;
  const numeros = ventana(total, actual, radio).map((pagina) => {
    if (pagina === null) {
      const hueco = crear('li', { className: 'cursos-paginas-hueco', textContent: '…' });
      hueco.setAttribute('aria-hidden', 'true');
      return hueco;
    }
    const boton = crear('button', { type: 'button', className: 'lecturas-pagina', textContent: String(pagina + 1) });
    escribirAtributo(boton, 'aria-label', traducible(CLAVE_PAGINA, { numero: pagina + 1, total }));
    if (pagina === actual) {
      boton.setAttribute('aria-current', 'page');
    }
    boton.addEventListener('click', () => ir(pagina));
    return crear('li', {}, boton);
  });
  lista.replaceChildren(
    pasoDePagina('anterior', 'lecturas-paso', () => ir(actual - 1)),
    ...numeros,
    pasoDePagina('siguiente', 'lecturas-paso', () => ir(actual + 1)),
  );
  marcarPasos(lista, actual, total, null);
}
