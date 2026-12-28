import { crear } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { conVersiones, traducible } from '../textos.js';
import { crearSelector } from './selector.js';

/**
 * @import { Territorio } from '../datos-globales/datos.js'
 * @import { Traducible } from '../textos.js'
 * @import { Sitios } from './ficha.js'
 * @import { Selector } from './selector.js'
 */

/**
 * @type {readonly { accion: Accion, grupo: 'anillo' | 'zoom' }[]}
 */
const MANDOS = Object.freeze([
  { accion: 'arriba', grupo: 'anillo' },
  { accion: 'izquierda', grupo: 'anillo' },
  { accion: 'centrar', grupo: 'anillo' },
  { accion: 'derecha', grupo: 'anillo' },
  { accion: 'abajo', grupo: 'anillo' },
  { accion: 'acercar', grupo: 'zoom' },
  { accion: 'alejar', grupo: 'zoom' },
]);

const ID_DE_LAS_INSTRUCCIONES = 'globo-instrucciones';

/**
 * @typedef {'izquierda' | 'derecha' | 'arriba' | 'abajo' | 'centrar' | 'acercar' | 'alejar'} Accion
 */
/**
 * @typedef {Object} Partes
 * @property {HTMLDivElement} raiz
 * @property {HTMLDivElement} escena
 * @property {HTMLCanvasElement} lienzo
 * @property {Map<Accion, HTMLButtonElement>} mandos
 * @property {HTMLParagraphElement} nota
 * @property {HTMLParagraphElement} aviso
 * @property {HTMLParagraphElement} estado
 * @property {Selector} selector
 * @property {Sitios} ficha
 * @property {2 | 3 | 4} nivel
 */

/**
 * @param {string} clase
 * @param {string} clave
 */
function parrafo(clase, clave) {
  return escribir(crear('p', { className: clase }), traducible(clave));
}

/**
 * @param {Territorio} territorio
 */
function nombreDe({ nombre }) {
  return conVersiones(nombre);
}

function crearEscena() {
  const lienzo = crear('canvas', { className: 'globo-lienzo', tabIndex: 0 });
  lienzo.setAttribute('role', 'img');
  /** @type {Map<Accion, HTMLButtonElement>} */
  const mandos = new Map();
  const grupos = {
    anillo: crear('div', { className: 'globo-mandos-anillo' }),
    zoom: crear('div', { className: 'globo-mandos-zoom' }),
  };
  for (const { accion, grupo } of MANDOS) {
    const boton = crear('button', { type: 'button', className: `globo-mando globo-mando--${accion}` });
    escribirAtributo(boton, 'aria-label', traducible(`globo.mando.${accion}`));
    escribirAtributo(boton, 'title', traducible(`globo.mando.${accion}`));
    mandos.set(accion, boton);
    grupos[grupo].append(boton);
  }
  const todos = crear('div', { className: 'globo-mandos' }, grupos.anillo, grupos.zoom);
  todos.setAttribute('role', 'group');
  escribirAtributo(todos, 'aria-label', traducible('globo.mandos'));
  return { escena: crear('div', { className: 'globo-escena' }, lienzo, todos), lienzo, mandos };
}

/**
 * @param {HTMLElement} contenedor
 * @param {2 | 3 | 4} nivel
 * @returns {Partes}
 */
export function crearPartes(contenedor, nivel) {
  const { escena, lienzo, mandos } = crearEscena();
  const instrucciones = parrafo('globo-instrucciones solo-lectores', 'globo.instrucciones');
  instrucciones.id = ID_DE_LAS_INSTRUCCIONES;
  lienzo.setAttribute('aria-describedby', ID_DE_LAS_INSTRUCCIONES);
  const aviso = crear('p', { className: 'globo-aviso', hidden: true });
  const nota = parrafo('globo-nota', 'globo.vista-plana');
  nota.hidden = true;
  const estado = crear('p', { className: 'globo-estado solo-lectores' });
  estado.setAttribute('role', 'status');
  const selector = crearSelector();
  const ficha = {
    arranque: crear('div', { className: 'globo-ficha' }),
    resto: crear('div', { className: 'globo-ficha globo-grupos' }),
  };
  const raiz = crear(
    'div',
    { className: 'globo' },
    crear(
      'div',
      { className: 'globo-arriba' },
      crear('div', { className: 'globo-columna-globo' }, escena, nota, aviso, instrucciones),
      crear('div', { className: 'globo-columna-ficha' }, selector.raiz, ficha.arranque),
    ),
    ficha.resto,
    estado,
  );
  contenedor.replaceChildren(raiz);
  return { raiz, escena, lienzo, mandos, aviso, nota, estado, selector, ficha, nivel };
}

/**
 * @param {Territorio} territorio
 * @returns {Traducible}
 */
export function anuncio(territorio) {
  const clave = territorio.tipo === 'region' ? 'globo.panel.anuncio-region' : 'globo.panel.anuncio';
  return traducible(clave, { territorio: nombreDe(territorio) });
}

/**
 * @param {Territorio | null} territorio
 * @returns {Traducible}
 */
export function descripcion(territorio) {
  return territorio
    ? traducible('globo.descripcion', { territorio: nombreDe(territorio) })
    : traducible('globo.descripcion.ninguno');
}
