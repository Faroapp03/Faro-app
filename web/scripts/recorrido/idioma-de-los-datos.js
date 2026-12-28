import { porId } from '../dom.js';
import { alCambiarIdioma, reescribirTextos } from '../idioma.js';
import { idiomaActual } from '../textos.js';
import { completarTraducciones } from './api.js';
import { hayTraduccionEn } from './datos-traducidos.js';

function mostrarMarca() {
  porId('marca-traduccion').hidden = !hayTraduccionEn(idiomaActual());
}

/**
 * @returns {Promise<void>}
 */
export async function completarDatosEnIdioma() {
  mostrarMarca();
  if (!(await completarTraducciones())) {
    return;
  }
  reescribirTextos();
  mostrarMarca();
}

export function iniciarIdiomaDeLosDatos() {
  alCambiarIdioma(completarDatosEnIdioma);
}
