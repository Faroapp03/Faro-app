import { icono } from './iconos-panel.js';

/** @typedef {'bien'|'curso'|'atencion'|'fallo'|'nada'} TonoEstado */

/** @param {TonoEstado} tono @param {string} palabra @returns {HTMLElement} */
export function marcaEstado(tono, palabra) {
  const marca = document.createElement('span');
  marca.className = `panel-estado panel-estado--${tono}`;
  const texto = document.createElement('span');
  texto.className = 'panel-estado-palabra';
  texto.textContent = palabra;
  marca.append(icono(`estado-${tono}`), texto);
  return marca;
}
