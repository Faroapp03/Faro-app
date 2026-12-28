import { porId } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { traducible } from '../textos.js';
import { formatearNumero } from './formato.js';

/** @import { Parte } from '../textos.js' */

/** @returns {HTMLOListElement} */
function lista() {
  const pasos = porId('rc-guia').querySelector('ol');
  if (!pasos) {
    throw new Error('La guía del recorrido no tiene su lista de pasos');
  }
  return pasos;
}

/**
 * @param {HTMLElement} pasos
 * @param {number} paso
 */
function marcarPasos(pasos, paso) {
  for (const item of pasos.children) {
    if (!(item instanceof HTMLElement)) {
      continue;
    }
    const suPaso = Number(item.dataset.paso);
    if (suPaso === paso) {
      item.setAttribute('aria-current', 'step');
    } else {
      item.removeAttribute('aria-current');
    }
    item.toggleAttribute('data-hecho', suPaso < paso);
  }
}

function alternarGuia() {
  const guia = porId('rc-guia');
  const boton = porId('alternar-guia');
  const mostrar = guia.hidden;
  guia.hidden = !mostrar;
  boton.setAttribute('aria-expanded', String(mostrar));
  escribirAtributo(boton, 'title', traducible(mostrar ? 'recorrido.guia.ocultar' : 'recorrido.guia.mostrar'));
}

/**
 * @param {{ paso: number, nombre: Parte, total: number }} enCurso
 */
export function marcarPasoEnLaGuia({ paso, nombre, total }) {
  const anterior = Number(document.body.dataset.paso ?? 1);
  const marcas = porId('rc-avance-marcas');
  if (paso !== anterior) {
    marcas.toggleAttribute('data-avanza', paso > anterior);
  }
  document.body.dataset.paso = String(paso);
  marcarPasos(lista(), paso);
  marcarPasos(marcas, paso);
  const cifras = { paso: formatearNumero(paso), total: formatearNumero(total) };
  escribir(porId('rc-paso-nombre'), nombre);
  escribir(porId('rc-paso-cifra'), traducible('recorrido.paso.pastilla', cifras));
}

export function iniciarGuia() {
  porId('alternar-guia').addEventListener('click', alternarGuia);
}
