import { texto as textoPanel } from '../scripts/textos.js';

/** @typedef {import('./estado-activacion.js').ActivacionObservada} ActivacionObservada */
/** @typedef {import('./cliente-cierre.js').ResultadoCierre} ResultadoCierre */
/** @typedef {{cerrar?:()=>void, resultadoCierre?:ResultadoCierre|null, ahora?:number}} AccionesActivacion */

const TERMINALES = ['confirmada', 'rechazada', 'abandonada'];
/** @param {HTMLElement} destino @param {string} texto */
function parrafo(destino, texto) {
  const nodo = document.createElement('p');
  nodo.textContent = texto;
  destino.append(nodo);
}
/** @param {HTMLElement} destino @param {() => void} cerrar */
function boton(destino, cerrar) {
  const nodo = document.createElement('button');
  nodo.type = 'button';
  nodo.textContent = textoPanel('panel.activacion.cierre.boton');
  nodo.addEventListener('click', () => {
    if (window.confirm(textoPanel('panel.activacion.cierre.confirmar'))) {
      nodo.disabled = true;
      cerrar();
    }
  });
  destino.append(nodo);
}
/**
 * @param {NonNullable<ActivacionObservada['cierre']>} cierre
 * @param {number} ahora
 * @returns {string}
 */
function textoDelCierre(cierre, ahora) {
  if (cierre.estado === 'web-cambiada') {
    return 'panel.activacion.cierre.web-cambiada';
  }
  if (cierre.estado === 'no-cumplido' || ahora >= cierre.caducaEn) {
    return 'panel.activacion.cierre.no-cumplido';
  }
  return cierre.estado === 'en-curso' ? 'panel.activacion.cierre.en-curso' : 'panel.activacion.cierre.sin-constancia';
}
/** @param {HTMLElement} destino @param {ActivacionObservada} activacion @param {AccionesActivacion} acciones */
export function mostrarCierre(destino, activacion, acciones) {
  if (TERMINALES.includes(activacion.fase)) {
    return;
  }
  const ahora = acciones.ahora ?? Date.now();
  const resultado = acciones.resultadoCierre;
  if (resultado && resultado !== 'solicitado') {
    parrafo(destino, textoPanel(`panel.activacion.cierre.${resultado}`));
  }
  const clave = activacion.cierre ? textoDelCierre(activacion.cierre, ahora) : null;
  if (clave) {
    parrafo(destino, textoPanel(clave));
  }
  if (acciones.cerrar && clave !== 'panel.activacion.cierre.en-curso') {
    boton(destino, acciones.cerrar);
  }
}
