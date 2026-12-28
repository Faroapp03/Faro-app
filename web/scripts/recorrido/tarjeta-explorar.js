import { crear } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { resolver, traducible } from '../textos.js';
import { datoOficial } from './datos-traducidos.js';
import { formatearNumero, ordenarPorTitulo } from './formato.js';

/** @import { Parte, Traducible } from '../textos.js' */
/** @import { GrupoHijo } from './traduccion-api.js' */

/**
 * @typedef {Object} DatosDeExplorar
 * @property {string} padre
 * @property {string} tituloPadre
 * @property {GrupoHijo[]} hijos
 * @property {(hijo: GrupoHijo) => void} alAbrir
 * @property {() => void} alContar
 */

/** @param {number} numero @returns {Traducible} */
function cuantasOcupaciones(numero) {
  return numero === 1
    ? traducible('recorrido.explorar.una-ocupacion')
    : traducible('recorrido.explorar.ocupaciones', { numero: formatearNumero(numero) });
}

/**
 * @param {{ titulo: Parte, detalle: Parte, alPulsar: () => void, nombre?: Parte }} boton
 */
function crearBoton({ titulo, detalle, alPulsar, nombre }) {
  const boton = crear(
    'button',
    { type: 'button', className: 'rc-opcion' },
    escribir(crear('strong'), titulo),
    ' ',
    escribir(crear('small', { className: 'rc-grupo-isco' }), detalle),
  );
  if (nombre) {
    escribirAtributo(boton, 'aria-label', nombre);
  }
  boton.addEventListener('click', alPulsar);
  return boton;
}

/** @param {Parte} titulo */
function crearTituloDeBloque(titulo) {
  return escribir(crear('h4', { className: 'rc-bloque-titulo' }), titulo);
}

/**
 * @param {Parte} titulo
 * @param {HTMLElement[]} botones
 */
function crearBloque(titulo, botones) {
  return [crearTituloDeBloque(titulo), crear('div', { className: 'rc-opciones' }, ...botones)];
}

/**
 * @param {Pick<DatosDeExplorar, 'padre' | 'tituloPadre' | 'hijos' | 'alAbrir'>} jerarquia
 */
function crearJerarquia({ padre, tituloPadre, hijos, alAbrir }) {
  const titulo = padre
    ? traducible('recorrido.explorar.dentro', { titulo: datoOficial(tituloPadre) })
    : traducible('recorrido.explorar.clasificacion');
  if (!hijos.length) {
    return [
      crearTituloDeBloque(titulo),
      escribir(crear('p', { className: 'rc-vacio' }), traducible('recorrido.explorar.vacio')),
    ];
  }
  const enOrden = ordenarPorTitulo(hijos, (hijo) => resolver(datoOficial(hijo.titulo)));
  const botones = enOrden.map((hijo) =>
    crearBoton({
      titulo: datoOficial(hijo.titulo),
      detalle: cuantasOcupaciones(hijo.ocupaciones),
      alPulsar: () => alAbrir(hijo),
    }),
  );
  return crearBloque(titulo, botones);
}

/**
 * @param {DatosDeExplorar} datos
 * @returns {{ nodos: HTMLElement[], foco: HTMLElement }}
 */
export function crearExploracion({ alContar, ...jerarquia }) {
  const contar = escribir(
    crear('button', { type: 'button', className: 'rc-boton-anadir' }),
    traducible('recorrido.explorar.contar'),
  );
  contar.addEventListener('click', alContar);
  const nodos = [...crearJerarquia(jerarquia), contar];
  const foco = nodos.find((nodo) => nodo.classList.contains('rc-opciones'))?.querySelector('button') ?? contar;
  return { nodos, foco };
}
