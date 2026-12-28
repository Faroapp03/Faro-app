import { crear } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { marcarPasos, pasoDePagina } from '../pasos-de-pagina.js';
import { traducible } from '../textos.js';

const CLAVE_PAGINA = 'datos-globales.pagina';

/**
 * @typedef {{ capitulos: HTMLElement[], barra: HTMLElement, lista: HTMLElement, estado: HTMLElement,
 *   actual: number, numeros: string[] }} Paginacion
 */

/** @param {Paginacion} paginacion @param {number} pagina */
function nombreDePagina(paginacion, pagina) {
  const numero = paginacion.numeros[pagina];
  return numero !== undefined
    ? traducible('datos-globales.region.apartado', { numero })
    : traducible(CLAVE_PAGINA, { numero: pagina + 1, total: paginacion.capitulos.length });
}

/** @param {Paginacion} paginacion */
function marcarActual({ lista, actual }) {
  const numeros = [...lista.querySelectorAll('button.dg-pagina')].filter((boton) => boton instanceof HTMLElement);
  for (const [posicion, boton] of numeros.entries()) {
    if (posicion === actual) {
      boton.setAttribute('aria-current', 'page');
    } else {
      boton.removeAttribute('aria-current');
    }
  }
  marcarPasos(lista, actual, numeros.length, numeros[actual] ?? null);
}

/** @param {Paginacion} paginacion */
function mostrar(paginacion) {
  for (const [posicion, capitulo] of paginacion.capitulos.entries()) {
    capitulo.hidden = posicion !== paginacion.actual;
  }
  marcarActual(paginacion);
}

/**
 * @param {Paginacion} paginacion
 * @param {number} pagina
 */
function irAPagina(paginacion, pagina) {
  if (pagina === paginacion.actual || pagina < 0 || pagina >= paginacion.capitulos.length) {
    return;
  }
  const antes = paginacion.barra.getBoundingClientRect?.().top;
  paginacion.actual = pagina;
  mostrar(paginacion);
  const despues = paginacion.barra.getBoundingClientRect?.().top;
  if (antes !== undefined && despues !== undefined && despues !== antes) {
    window.scrollBy({ top: despues - antes, behavior: 'instant' });
  }
  const id = paginacion.capitulos[pagina]?.querySelector('h2')?.id;
  if (id) {
    globalThis.history?.replaceState(null, '', `#${id}`);
  }
  escribir(paginacion.estado, nombreDePagina(paginacion, pagina));
}

/**
 * @param {Paginacion} paginacion
 * @param {Element} destino
 * @returns {boolean}
 */
export function abrirPaginaDe(paginacion, destino) {
  const posicion = paginacion.capitulos.findIndex((capitulo) => capitulo === destino || capitulo.contains(destino));
  if (posicion < 0) {
    return false;
  }
  paginacion.actual = posicion;
  mostrar(paginacion);
  return true;
}

/**
 * @param {() => Paginacion | null} leer
 * @param {HTMLElement} resumen
 */
export function seguirFragmento(leer, resumen) {
  globalThis.addEventListener?.('hashchange', () => {
    const id = location.hash.slice(1);
    const destino = id ? document.getElementById(id) : resumen;
    const paginacion = leer();
    if (destino && paginacion && abrirPaginaDe(paginacion, destino)) {
      destino.scrollIntoView({ block: 'start' });
    }
  });
}

/**
 * @param {{ capitulos: HTMLElement[], barra: HTMLElement, lista: HTMLElement, estado: HTMLElement, numeros?: string[] }} partes
 * @returns {Paginacion}
 */
export function paginarCapitulos({ capitulos, barra, lista, estado, numeros = [] }) {
  /** @type {Paginacion} */
  const paginacion = {
    capitulos,
    barra,
    lista,
    estado,
    actual: 0,
    numeros: numeros.map((numero) => numero.replace(/^0+(?=\d)/, '')),
  };
  const total = capitulos.length;
  lista.replaceChildren(
    pasoDePagina('anterior', 'dg-paso', () => irAPagina(paginacion, paginacion.actual - 1)),
    ...capitulos.map((_, pagina) => {
      const boton = crear('button', {
        type: 'button',
        className: 'dg-pagina',
        textContent: paginacion.numeros[pagina] ?? String(pagina + 1),
      });
      escribirAtributo(boton, 'aria-label', nombreDePagina(paginacion, pagina));
      boton.addEventListener('click', () => irAPagina(paginacion, pagina));
      return crear('li', {}, boton);
    }),
    pasoDePagina('siguiente', 'dg-paso', () => irAPagina(paginacion, paginacion.actual + 1)),
  );
  barra.hidden = total < 2;
  const fragmento = (globalThis.location?.hash ?? '').replace(/^#/, '');
  const pedida = /^[\w-]+$/.test(fragmento)
    ? capitulos.findIndex((capitulo) => capitulo.id === fragmento || capitulo.querySelector(`#${fragmento}`))
    : -1;
  paginacion.actual = Math.max(0, pedida);
  mostrar(paginacion);
  return paginacion;
}

export { abrirDesplegablesDelFragmento } from '../desplegables.js';
