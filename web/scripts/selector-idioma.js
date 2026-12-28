import { crearAviso } from './aviso.js';
import { PaginaIncompleta } from './dom.js';
import { alCambiarIdioma, cambiarIdioma, DiccionarioNoCargado, VersionNueva } from './idioma.js';
import { hayDiccionario, idiomaActual, traducible } from './textos.js';

/** @import { AvisoFlotante } from './aviso.js' */

/**
 * @type {Record<string, number>}
 */
const PASOS_DE_FLECHA = { ArrowDown: 1, ArrowUp: -1 };
const OPCION_DE_MENU = 'menuitemradio';

/**
 * @returns {void}
 */
function marcarIdiomaEnUso() {
  for (const boton of document.querySelectorAll('[data-cambiar-idioma]')) {
    if (!(boton instanceof HTMLElement)) {
      continue;
    }
    const enUso = String(boton.dataset.cambiarIdioma === idiomaActual());
    boton.setAttribute(boton.getAttribute('role') === OPCION_DE_MENU ? 'aria-checked' : 'aria-pressed', enUso);
  }
}

/**
 * @template {Element} Elemento
 * @param {Element} selector
 * @param {string} css
 * @param {abstract new () => Elemento} Clase
 * @returns {Elemento}
 */
function dentroDe(selector, css, Clase) {
  const elemento = selector.querySelector(css);
  if (!(elemento instanceof Clase)) {
    throw new PaginaIncompleta(`El selector de la cabecera no tiene ${css}`);
  }
  return elemento;
}

/**
 * @param {Element} selector
 */
function crearMenu(selector) {
  const boton = dentroDe(selector, '[aria-haspopup="menu"]', HTMLButtonElement);
  const lista = dentroDe(selector, '[role="menu"]', HTMLElement);
  const opciones = [...lista.querySelectorAll(`[role="${OPCION_DE_MENU}"]`)].filter(
    (opcion) => opcion instanceof HTMLButtonElement,
  );
  const abierto = () => boton.getAttribute('aria-expanded') === 'true';
  /** @param {number} posicion */
  const enfocar = (posicion) => opciones.at(posicion % opciones.length)?.focus();
  const posicionEnUso = () =>
    Math.max(
      0,
      opciones.findIndex((opcion) => opcion.dataset.cambiarIdioma === idiomaActual()),
    );

  const abrir = (posicion = posicionEnUso()) => {
    lista.hidden = false;
    boton.setAttribute('aria-expanded', 'true');
    enfocar(posicion);
  };
  const cerrar = ({ devolverFoco = false } = {}) => {
    if (!abierto()) {
      return;
    }
    lista.hidden = true;
    boton.setAttribute('aria-expanded', 'false');
    if (devolverFoco) {
      boton.focus();
    }
  };
  return { boton, lista, opciones, abierto, abrir, cerrar, enfocar };
}

/**
 * @param {string} tecla
 * @param {number} actual
 * @param {number} total
 * @returns {number | undefined}
 */
function destinoDeTecla(tecla, actual, total) {
  const paso = PASOS_DE_FLECHA[tecla];
  if (paso !== undefined) {
    return actual + paso;
  }
  if (tecla === 'Home') {
    return 0;
  }
  if (tecla === 'End') {
    return total - 1;
  }
  return undefined;
}

/**
 * @param {ReturnType<typeof crearMenu>} menu
 * @param {KeyboardEvent} evento
 */
function moverseConElTeclado(menu, evento) {
  const enfocada = document.activeElement;
  const actual = enfocada instanceof HTMLButtonElement ? menu.opciones.indexOf(enfocada) : -1;
  const destino = destinoDeTecla(evento.key, actual, menu.opciones.length);
  if (destino !== undefined) {
    evento.preventDefault();
    menu.enfocar(destino);
  } else if (evento.key === 'Tab') {
    menu.cerrar();
  }
}

/**
 * @param {Element} selector
 * @param {ReturnType<typeof crearMenu>} menu
 * @param {KeyboardEvent} evento
 */
function cerrarConEscape(selector, menu, evento) {
  if (evento.key !== 'Escape' || !menu.abierto()) {
    return;
  }
  evento.preventDefault();
  const enfocado = document.activeElement;
  menu.cerrar({ devolverFoco: !enfocado || enfocado === document.body || selector.contains(enfocado) });
}

/**
 * @param {Element} selector
 */
function conectarMenu(selector) {
  const menu = crearMenu(selector);
  menu.boton.addEventListener('click', () => (menu.abierto() ? menu.cerrar() : menu.abrir()));
  menu.boton.addEventListener('keydown', (evento) => {
    if (evento.key !== 'ArrowDown' && evento.key !== 'ArrowUp') {
      return;
    }
    menu.abrir(evento.key === 'ArrowDown' ? 0 : menu.opciones.length - 1);
    evento.preventDefault();
  });
  menu.lista.addEventListener('keydown', (evento) => moverseConElTeclado(menu, evento));
  document.addEventListener('keydown', (evento) => cerrarConEscape(selector, menu, evento));
  menu.lista.addEventListener('click', ({ target }) => {
    if (target instanceof Element && target.closest('[data-cambiar-idioma]')) {
      menu.cerrar({ devolverFoco: true });
    }
  });
  document.addEventListener('click', ({ target }) => {
    if (!(target instanceof Node) || !selector.contains(target)) {
      menu.cerrar();
    }
  });
}

/**
 * @type {AvisoFlotante | null}
 */
let avisoDeFallo = null;

/**
 * @param {string} idioma
 * @param {{ porVersion?: boolean }} [opciones]
 * @returns {void}
 */
export function avisarDeIdiomaNoCargado(idioma, { porVersion = false } = {}) {
  if (!hayDiccionario(idiomaActual())) {
    return;
  }
  avisoDeFallo ??= crearAviso({
    nombre: traducible('comun.idioma.aviso-nombre'),
    botones: [{ texto: traducible('comun.cerrar'), secundario: true, alPulsar: () => avisoDeFallo?.ocultar() }],
  });
  const nombre = traducible(`comun.idioma.nombre.${idioma}`);
  const clave = porVersion ? 'comun.idioma.no-cargado-version' : 'comun.idioma.no-cargado';
  avisoDeFallo.mostrar(traducible(clave, { idioma: nombre }));
}

/**
 * @param {HTMLElement} boton
 * @returns {Promise<void>}
 */
async function cambiarConElBoton(boton) {
  const idioma = boton.dataset.cambiarIdioma;
  if (!idioma) {
    return;
  }
  try {
    await cambiarIdioma(idioma);
    avisoDeFallo?.ocultar();
  } catch (error) {
    if (!(error instanceof DiccionarioNoCargado || error instanceof VersionNueva)) {
      throw error;
    }
    avisarDeIdiomaNoCargado(idioma, { porVersion: error instanceof VersionNueva });
  }
}

/**
 * @returns {void}
 */
export function iniciarSelectorIdioma() {
  for (const selector of document.querySelectorAll('[data-selector-idioma]')) {
    conectarMenu(selector);
  }
  document.addEventListener('click', ({ target }) => {
    const boton = target instanceof Element ? target.closest('[data-cambiar-idioma]') : null;
    if (boton instanceof HTMLElement) {
      void cambiarConElBoton(boton);
    }
  });
  alCambiarIdioma(marcarIdiomaEnUso);
  marcarIdiomaEnUso();
}
