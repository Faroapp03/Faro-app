import './sitio.js';
import { crear } from './dom.js';
import { escribir, escribirAtributo } from './idioma.js';
import { marcarPasos, pasoDePagina } from './pasos-de-pagina.js';
import { traducible } from './textos.js';

const CLAVE_NUMERO = 'comun.etapas.paso';
const CLAVE_PANEL = 'comun.etapas.controles';
const CLAVE_GESTO = 'comun.paginas.gesto';
const GESTO = Object.freeze({ distancia: 60, proporcion: 1.5, duracion: 700 });
const MANO = Object.freeze({ espera: 900, visible: 4200, salida: 400 });
const MOVIL = '(width <= 600px)';
const TACTIL = '(pointer: coarse)';
const SVG = 'http://www.w3.org/2000/svg';
const COMPACTO = 'etapas-paginas--compacto';
const TRAZO_MANO =
  'M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1.5a1.5 1.5 0 0 1 3 0V11m0-1a1.5 1.5 0 0 1 3 0v4.5A6.5 6.5 0 0 1 11.5 21h-.6a6 6 0 0 1-4.6-2.2L3.6 15.4a1.6 1.6 0 0 1 2.4-2.1L9 15.5';

const enMovil = () => window.matchMedia?.(MOVIL).matches ?? false;

/**
 * @param {HTMLElement} panel
 * @param {HTMLElement} lista
 */
function ajustarAlAncho(panel, lista) {
  const medir = () => {
    panel.classList.remove(COMPACTO);
    panel.classList.toggle(COMPACTO, lista.scrollWidth > lista.clientWidth + 1);
  };
  if ('ResizeObserver' in window) {
    new ResizeObserver(medir).observe(panel);
  }
}

/**
 * @param {HTMLAnchorElement[]} enlaces
 * @param {{ clase: string, clavePaso: string, clavePanel: string }} forma
 * @param {(destino: number) => void} ir
 * @param {() => number} actual
 * @returns {{ panel: HTMLElement, lista: HTMLElement, numeros: HTMLButtonElement[] }}
 */
function crearPanel(enlaces, { clase, clavePaso, clavePanel }, ir, actual) {
  const total = enlaces.length;
  const numeros = enlaces.map((enlace, posicion) => {
    const boton = /** @type {HTMLButtonElement} */ (
      crear('button', {
        type: 'button',
        className: 'etapas-pagina',
        textContent: String(posicion + 1),
      })
    );
    const clave = enlace.querySelector('.etapas-nombre[data-texto], [data-texto]')?.getAttribute('data-texto') ?? '';
    const nombre = clave ? traducible(clave) : (enlace.textContent ?? '').trim();
    escribirAtributo(boton, 'aria-label', traducible(clavePaso, { numero: posicion + 1, total, nombre }));
    boton.addEventListener('click', () => ir(posicion));
    return boton;
  });
  const lista = crear(
    'ol',
    { className: 'etapas-paginas-lista' },
    pasoDePagina('anterior', 'etapas-paso', () => ir(actual() - 1)),
    ...numeros.map((boton) => crear('li', {}, boton)),
    pasoDePagina('siguiente', 'etapas-paso', () => ir(actual() + 1)),
  );
  const panel = crear('nav', { className: `etapas-paginas ${clase}` }, lista);
  escribirAtributo(panel, 'aria-label', traducible(clavePanel));
  ajustarAlAncho(panel, lista);
  return { panel, lista, numeros };
}

/** @param {HTMLElement} donde */
function ensenarGesto(donde) {
  setTimeout(() => {
    const dibujo = document.createElementNS(SVG, 'svg');
    dibujo.setAttribute('viewBox', '0 0 24 24');
    const trazo = document.createElementNS(SVG, 'path');
    trazo.setAttribute('d', TRAZO_MANO);
    dibujo.append(trazo);
    const flechas = crear('span', { className: 'etapas-gesto-flechas', textContent: '‹   ›' });
    const mano = crear('span', { className: 'etapas-gesto-mano' }, dibujo);
    const aviso = crear(
      'div',
      { className: 'etapas-gesto' },
      crear('span', { className: 'etapas-gesto-dibujo' }, flechas, mano),
    );
    aviso.setAttribute('aria-hidden', 'true');
    donde.append(aviso);
    aviso.append(escribir(crear('span', { className: 'etapas-gesto-frase' }), traducible(CLAVE_GESTO)));
    const quitar = () => {
      aviso.classList.add('es-saliente');
      setTimeout(() => aviso.remove(), MANO.salida);
    };
    setTimeout(quitar, MANO.visible);
    window.addEventListener('touchstart', quitar, { once: true, passive: true });
  }, MANO.espera);
}

/**
 * @param {HTMLElement} zona
 * @param {(paso: number) => void} avanzar
 */
function seguirGestos(zona, avanzar) {
  /** @type {{ x: number, y: number, t: number } | null} */
  let inicio = null;
  zona.addEventListener(
    'touchstart',
    (evento) => {
      const toque = evento.touches[0];
      const origen = evento.target instanceof Element ? evento.target : null;
      const campo = origen?.closest('input, textarea, select, [contenteditable]');
      inicio =
        evento.touches.length === 1 && toque && !campo ? { x: toque.clientX, y: toque.clientY, t: Date.now() } : null;
    },
    { passive: true },
  );
  zona.addEventListener(
    'touchend',
    (evento) => {
      const toque = evento.changedTouches[0];
      const desde = inicio;
      inicio = null;
      if (!desde || !toque || !enMovil()) {
        return;
      }
      const dx = toque.clientX - desde.x;
      const dy = toque.clientY - desde.y;
      const rapido = Date.now() - desde.t <= GESTO.duracion;
      if (rapido && Math.abs(dx) >= GESTO.distancia && Math.abs(dx) >= Math.abs(dy) * GESTO.proporcion) {
        avanzar(dx < 0 ? 1 : -1);
      }
    },
    { passive: true },
  );
}

/**
 * @param {{ lista: HTMLElement, numeros: HTMLButtonElement[] }[]} paneles
 * @param {number} posicion
 */
function marcar(paneles, posicion) {
  for (const { lista, numeros } of paneles) {
    for (const [indice, boton] of numeros.entries()) {
      if (indice === posicion) {
        boton.setAttribute('aria-current', 'page');
      } else {
        boton.removeAttribute('aria-current');
      }
    }
    marcarPasos(lista, posicion, numeros.length, numeros[posicion] ?? null);
  }
}

/**
 * @param {HTMLElement} contenedor
 * @returns {boolean}
 */
function paginar(contenedor) {
  const barra = contenedor.querySelector(':scope > [data-etapas-barra]');
  const listaDeLaBarra = barra?.querySelector(':scope > ol');
  if (!(barra instanceof HTMLElement) || !listaDeLaBarra || barra.hidden) {
    return false;
  }
  const enlaces = /** @type {HTMLAnchorElement[]} */ ([...listaDeLaBarra.querySelectorAll('a')]);
  const actual = () => enlaces.findIndex((enlace) => enlace.hasAttribute('aria-current'));
  /** @type {{ panel: HTMLElement, lista: HTMLElement, numeros: HTMLButtonElement[] }[]} */
  const paneles = [];
  const repintar = () => marcar(paneles, actual());
  /**
   * @param {number} destino
   * @param {HTMLElement | null} ancla
   */
  const ir = (destino, ancla) => {
    if (destino < 0 || destino >= enlaces.length || destino === actual()) {
      return;
    }
    const antes = ancla?.getBoundingClientRect().top;
    enlaces[destino]?.click();
    repintar();
    if (!ancla || antes === undefined) {
      return;
    }
    const despues = ancla.getBoundingClientRect().top;
    if (despues !== antes) {
      window.scrollBy({ top: despues - antes, behavior: 'instant' });
    }
    const numero = ancla.querySelector('[aria-current="page"]');
    if (numero instanceof HTMLElement) {
      numero.focus({ preventScroll: true });
    }
  };
  const forma = {
    clavePaso: contenedor.dataset.etapasClavePaso || CLAVE_NUMERO,
    clavePanel:
      contenedor.querySelector('[data-etapas-controles]')?.getAttribute('data-texto-aria-label') || CLAVE_PANEL,
  };
  const arriba = crearPanel(enlaces, { ...forma, clase: 'etapas-paginas--arriba' }, (d) => ir(d, arriba.panel), actual);
  const pie = crearPanel(enlaces, { ...forma, clase: 'etapas-paginas--pie' }, (d) => ir(d, pie.panel), actual);
  paneles.push(arriba, pie);
  barra.insertBefore(arriba.panel, listaDeLaBarra);
  contenedor.append(pie.panel);
  contenedor.classList.add('etapas--paginadas');
  new MutationObserver(repintar).observe(listaDeLaBarra, {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-current'],
  });
  repintar();
  seguirGestos(contenedor, (paso) => ir(actual() + paso, null));
  return true;
}

function iniciar() {
  const recorridos = [
    ...document.querySelectorAll('[data-etapas][data-etapas-paginas]:not([data-etapas="segmentos"])'),
  ].filter((contenedor) => contenedor instanceof HTMLElement);
  const paginados = recorridos.filter((contenedor) => paginar(/** @type {HTMLElement} */ (contenedor)));
  if (paginados.length && enMovil() && (window.matchMedia?.(TACTIL).matches ?? false)) {
    ensenarGesto(document.body);
  }
}

iniciar();
