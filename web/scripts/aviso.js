import { crear } from './dom.js';
import { escribir, escribirAtributo } from './idioma.js';

/** @import { Parte } from './textos.js' */

/**
 * @typedef {Object} BotonDelAviso
 * @property {Parte} texto
 * @property {Parte} [nombre]
 * @property {boolean} [secundario]
 * @property {() => void} alPulsar
 */
/**
 * @typedef {Object} AvisoFlotante
 * @property {HTMLElement} elemento
 * @property {(mensaje: Parte, anuncio?: Parte) => void} mostrar
 * @property {() => void} ocultar
 */

/**
 * @param {BotonDelAviso} boton
 * @returns {HTMLButtonElement}
 */
function crearBoton({ texto, nombre, secundario = false, alPulsar }) {
  const clase = secundario ? { className: 'aviso-flotante-secundario' } : {};
  const boton = escribir(crear('button', { type: 'button', ...clase }), texto);
  if (nombre) {
    escribirAtributo(boton, 'aria-label', nombre);
  }
  boton.addEventListener('click', alPulsar);
  return boton;
}

/**
 * @param {{ nombre: Parte, botones: BotonDelAviso[], duracionMs?: number }} aviso
 * @returns {AvisoFlotante}
 */
export function crearAviso({ nombre, botones, duracionMs }) {
  const texto = crear('span');
  const aviso = crear('section', { className: 'aviso-flotante', hidden: true }, texto, ...botones.map(crearBoton));
  escribirAtributo(aviso, 'aria-label', nombre);
  const regionViva = crear('p', { className: 'solo-lectores' });
  regionViva.setAttribute('role', 'status');
  document.body.append(regionViva, aviso);
  /** @type {number | undefined} */
  let reloj;

  function ocultar() {
    if (reloj !== undefined) {
      window.clearTimeout(reloj);
      reloj = undefined;
    }
    aviso.hidden = true;
    escribir(regionViva, '');
  }

  return {
    elemento: aviso,
    mostrar(mensaje, anuncio = mensaje) {
      escribir(texto, mensaje);
      aviso.hidden = false;
      escribir(regionViva, anuncio);
      if (duracionMs !== undefined) {
        window.clearTimeout(reloj);
        reloj = window.setTimeout(ocultar, duracionMs);
      }
    },
    ocultar,
  };
}
