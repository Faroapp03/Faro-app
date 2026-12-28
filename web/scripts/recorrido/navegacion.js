import { porId } from '../dom.js';
import { traducible } from '../textos.js';
import { mostrarCompositor } from './compositor.js';
import { quitarSugerencias } from './conversacion.js';
import { limpiarEntregaFinal } from './entrega-final.js';
import { marcarPasoEnLaGuia } from './guia.js';

/** @import { Traducible } from '../textos.js' */

export const PASO_RELATO = 1;
export const PASO_OCUPACION = 2;
export const PASO_TAREAS = 3;
export const PASO_INFORME = 4;

const TARJETAS = Object.freeze({ [PASO_OCUPACION]: 'tarjeta-ocupacion', [PASO_TAREAS]: 'tarjeta-tareas' });

/**
 * @param {number} paso
 * @returns {Traducible}
 */
function nombreDelPaso(paso) {
  return traducible(`recorrido.paso.${paso}.nombre`);
}

/**
 * @param {number} paso
 * @returns {void}
 */
export function irA(paso) {
  if (paso !== PASO_INFORME) {
    limpiarEntregaFinal();
  }
  quitarSugerencias();
  marcarPasoEnLaGuia({ paso, nombre: nombreDelPaso(paso), total: PASO_INFORME });
  for (const [suPaso, id] of Object.entries(TARJETAS)) {
    porId(id).hidden = Number(suPaso) !== paso;
  }
  porId(`paso-${PASO_INFORME}`).hidden = paso !== PASO_INFORME;
  delete document.body.dataset.informe;
  mostrarCompositor(paso !== PASO_INFORME);
}
