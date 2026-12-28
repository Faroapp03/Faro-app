import './sitio.js';
import { crear } from './dom.js';
import { escribir, escribirAtributo } from './idioma.js';
import { marcarPasos, pasoDePagina } from './pasos-de-pagina.js';
import { traducible } from './textos.js';

const POR_PAGINA = 6;
const OTRA = 'data-otra-pagina';
const FICHA = 'li.credito';

/**
 * @typedef {{ elemento: Element, fichas: Element[] }} Dependiente
 * @typedef {{ seccion: HTMLElement, fichas: Element[], dependientes: Dependiente[], reparto: [number, number][],
 *   actual: number, lista: HTMLElement | null, numeros: HTMLButtonElement[], cuenta: HTMLElement | null }} Estado
 */

/**
 * @param {number} total
 * @returns {[number, number][]}
 */
function repartir(total) {
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const base = Math.floor(total / paginas);
  /** @type {[number, number][]} */
  const reparto = [];
  let desde = 0;
  for (let pagina = 0; pagina < paginas; pagina += 1) {
    const hasta = desde + base + (pagina < total % paginas ? 1 : 0);
    reparto.push([desde, hasta]);
    desde = hasta;
  }
  return reparto;
}

/** @param {Element} elemento @returns {Element[]} */
const fichasDe = (elemento) => [...elemento.querySelectorAll(FICHA)];

/** @param {Element[]} grupos @returns {Dependiente[]} */
function gruposYSubgrupos(grupos) {
  return grupos.flatMap((grupo) => [
    { elemento: grupo, fichas: fichasDe(grupo) },
    ...[...grupo.querySelectorAll(':scope > h4')].map((subgrupo) => ({
      elemento: subgrupo,
      fichas: subgrupo.nextElementSibling ? fichasDe(subgrupo.nextElementSibling) : [],
    })),
  ]);
}

/**
 * @param {HTMLElement} seccion
 * @param {Element[]} grupos
 * @returns {Dependiente[]}
 */
function sueltos(seccion, grupos) {
  /** @type {Dependiente[]} */
  const dependientes = [];
  /** @type {Element[] | null} */
  let deLaParte = null;
  /** @type {Element | null} */
  let grupoAnterior = null;
  for (const hijo of seccion.children) {
    if (hijo.classList.contains('credito-grupo')) {
      grupoAnterior = hijo;
      deLaParte = null;
      continue;
    }
    if (hijo.classList.contains('creditos-parte')) {
      deLaParte = grupos.filter((grupo) => hijo.compareDocumentPosition(grupo) & Node.DOCUMENT_POSITION_FOLLOWING);
    }
    const de = deLaParte ?? (grupoAnterior ? [grupoAnterior] : null);
    if (de) {
      dependientes.push({ elemento: hijo, fichas: de.flatMap(fichasDe) });
    }
  }
  return dependientes;
}

/**
 * @param {HTMLElement} seccion
 * @returns {Dependiente[]}
 */
function dependientesDe(seccion) {
  const grupos = [...seccion.querySelectorAll(':scope > .credito-grupo')];
  return [...gruposYSubgrupos(grupos), ...sueltos(seccion, grupos)];
}

/** @param {Estado} estado @param {number} pagina */
function mostrar(estado, pagina) {
  const [desde, hasta] = estado.reparto[pagina] ?? [0, estado.fichas.length];
  for (const [posicion, ficha] of estado.fichas.entries()) {
    ficha.toggleAttribute(OTRA, posicion < desde || posicion >= hasta);
  }
  for (const { elemento, fichas } of estado.dependientes) {
    elemento.toggleAttribute(OTRA, !fichas.some((ficha) => !ficha.hasAttribute(OTRA)));
  }
  estado.actual = pagina;
  estado.numeros.forEach((numero, posicion) => {
    if (posicion === pagina) {
      numero.setAttribute('aria-current', 'page');
    } else {
      numero.removeAttribute('aria-current');
    }
  });
  if (estado.lista && estado.cuenta) {
    marcarPasos(estado.lista, pagina, estado.reparto.length, estado.numeros[pagina] ?? null);
    escribir(
      estado.cuenta,
      traducible('creditos.paginas.cuenta', { desde: desde + 1, hasta, total: estado.fichas.length }),
    );
  }
}

/**
 * @param {Estado} estado
 * @param {number} pagina
 */
function ir(estado, pagina) {
  if (pagina < 0 || pagina >= estado.reparto.length || pagina === estado.actual) {
    return;
  }
  const panel = estado.lista?.parentElement;
  const antes = panel?.getBoundingClientRect().top;
  mostrar(estado, pagina);
  const despues = panel?.getBoundingClientRect().top;
  if (antes !== undefined && despues !== undefined && despues !== antes) {
    window.scrollBy({ top: despues - antes, behavior: 'instant' });
  }
}

/** @param {Estado} estado @returns {HTMLElement} */
function crearPanel(estado) {
  const total = estado.reparto.length;
  estado.numeros = estado.reparto.map((_, posicion) => {
    const numero = crear('button', { type: 'button', className: 'creditos-pagina', textContent: String(posicion + 1) });
    escribirAtributo(numero, 'aria-label', traducible('creditos.pagina.nombre', { numero: posicion + 1, total }));
    numero.addEventListener('click', () => ir(estado, posicion));
    return numero;
  });
  estado.lista = crear(
    'ol',
    { className: 'creditos-paginas-lista' },
    pasoDePagina('anterior', 'creditos-paso', () => ir(estado, estado.actual - 1)),
    ...estado.numeros.map((numero) => crear('li', {}, numero)),
    pasoDePagina('siguiente', 'creditos-paso', () => ir(estado, estado.actual + 1)),
  );
  estado.cuenta = crear('p', { className: 'creditos-paginas-cuenta' });
  estado.cuenta.setAttribute('role', 'status');
  const panel = crear('nav', { className: 'creditos-paginas' }, estado.lista, estado.cuenta);
  escribirAtributo(panel, 'aria-label', traducible('creditos.paginas.nombre'));
  return panel;
}

function preparar(/** @type {HTMLElement} */ seccion) {
  /** @type {Estado} */
  const estado = {
    seccion,
    fichas: fichasDe(seccion),
    dependientes: dependientesDe(seccion),
    reparto: [],
    actual: 0,
    lista: null,
    numeros: [],
    cuenta: null,
  };
  estado.reparto = repartir(estado.fichas.length);
  if (estado.reparto.length > 1) {
    seccion.append(crearPanel(estado));
  }
  mostrar(estado, 0);
  return estado;
}

/** @param {Estado[]} estados */
function abrirLaDelFragmento(estados) {
  const destino = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  const ficha = destino?.closest(FICHA);
  for (const estado of estados) {
    const posicion = ficha ? estado.fichas.indexOf(ficha) : -1;
    if (posicion >= 0) {
      const pagina = estado.reparto.findIndex(([desde, hasta]) => posicion >= desde && posicion < hasta);
      if (pagina !== estado.actual) {
        mostrar(estado, pagina);
        requestAnimationFrame(() => destino?.scrollIntoView({ block: 'start', behavior: 'instant' }));
      }
      return;
    }
  }
}

const estados = [...document.querySelectorAll('.creditos .etapa')]
  .filter((seccion) => seccion instanceof HTMLElement)
  .map((seccion) => preparar(/** @type {HTMLElement} */ (seccion)));
abrirLaDelFragmento(estados);
window.addEventListener('hashchange', () => abrirLaDelFragmento(estados));
