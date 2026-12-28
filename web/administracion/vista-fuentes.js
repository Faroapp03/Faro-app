import { texto } from '../scripts/textos.js';
import { mostrarEstadoDatos } from './vista-datos.js';
import { mostrarRetenidos } from './vista-retenidos.js';

/** @typedef {import('./estado-datos.js').EstadoDatosPanel} EstadoDatosPanel */

/**
 * @param {{estadoDatos:HTMLElement,retenidos:HTMLElement,retenidosLista:HTMLElement}} vista
 * @param {EstadoDatosPanel|null} datos
 * @param {boolean} [deLaActualizacionAnterior]
 */
export function mostrarFuentes(vista, datos, deLaActualizacionAnterior = false) {
  mostrarEstadoDatos(vista.estadoDatos, datos);
  if (datos && deLaActualizacionAnterior) {
    const nota = document.createElement('p');
    nota.className = 'panel-datos-anteriores';
    nota.setAttribute('data-requiere-atencion', 'si');
    nota.textContent = texto('panel.datos.de-la-actualizacion-anterior');
    vista.estadoDatos.replaceChildren(nota, ...Array.from(vista.estadoDatos.childNodes));
  }
  mostrarRetenidos({ bloque: vista.retenidos, lista: vista.retenidosLista }, datos);
}
