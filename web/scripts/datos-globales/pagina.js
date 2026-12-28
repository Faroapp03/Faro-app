import { llevarAlDestino } from '../desplegables.js';
import { porId } from '../dom.js';
import { escribir } from '../idioma.js';
import { traducible } from '../textos.js';
import { DatosGlobalesNoDisponibles, DatosGlobalesNoValidos, pedirDatosGlobales } from './datos.js';

/**
 * @import { DatosGlobales } from './datos.js'
 */

const ESPERA_DE_LOS_DATOS_MS = 30_000;

/**
 * @param {string} generado
 * @returns {string}
 */
export function fechaDeConsulta(generado) {
  return generado.split('-').reverse().join('/');
}

/**
 * @param {DatosGlobales} datos
 */
function escribirPortada(datos) {
  porId('datos-globales-muestra').hidden = !datos.muestra;
  const consultadas = document.getElementById('datos-globales-consultadas');
  if (consultadas) {
    escribir(consultadas, traducible('datos-globales.fuentes.consultadas', { fecha: fechaDeConsulta(datos.generado) }));
  }
}

/**
 * @param {(datos: DatosGlobales) => void | Promise<void>} ensenar
 * @returns {Promise<void>}
 */
export async function cargarLaPagina(ensenar) {
  const fragmento = location.hash;
  const estado = porId('datos-globales-estado');
  escribir(estado, traducible('datos-globales.estado.cargando'));
  const pedir = (/** @type {URL} */ direccion) =>
    fetch(direccion, { mode: 'same-origin', signal: AbortSignal.timeout(ESPERA_DE_LOS_DATOS_MS) });
  try {
    const datos = await pedirDatosGlobales(pedir, new URL('./', location.href));
    escribirPortada(datos);
    await ensenar(datos);
    escribir(estado, '');
    if (fragmento && fragmento === location.hash) {
      llevarAlDestino(fragmento.slice(1));
    }
  } catch (error) {
    const motivo = error instanceof DatosGlobalesNoValidos ? 'no-validos' : 'no-disponibles';
    escribir(estado, traducible(`datos-globales.estado.${motivo}`));
    if (error instanceof DatosGlobalesNoValidos || error instanceof DatosGlobalesNoDisponibles) {
      console.warn('Faro no puede enseñar los datos globales.', error);
      return;
    }
    throw error;
  }
}
