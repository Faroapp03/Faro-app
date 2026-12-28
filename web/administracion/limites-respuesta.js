import { MAX_CATALOGO_PRIVADO_BYTES } from './catalogo-privado.js';
export const MAX_RESPUESTA_PANEL_BYTES = 8192;
const MAX_ACCESOS_BYTES = 65536;
const MAX_DATOS_BYTES = 131072;
const MAX_ENCUESTA_BYTES = 65536;
const MAX_REGISTRO_PANEL_BYTES = 81920;
const MAX_ADMINISTRADORES_BYTES = 98304;
/** @param {string} ruta */
export function limiteRespuesta(ruta) {
  if (ruta === 'datos/ofertas-ocultas') {
    return MAX_CATALOGO_PRIVADO_BYTES;
  }
  if (ruta.startsWith('encuesta/')) {
    return MAX_ENCUESTA_BYTES;
  }
  if (ruta === 'sesion/registro') {
    return MAX_REGISTRO_PANEL_BYTES;
  }
  if (ruta.startsWith('administradores/')) {
    return MAX_ADMINISTRADORES_BYTES;
  }
  if (ruta === 'accesos/leer') {
    return MAX_ACCESOS_BYTES;
  }
  if (
    ruta.startsWith('instituciones/') ||
    ruta === 'datos/estado' ||
    ruta.startsWith('datos/vigilante/') ||
    ruta === 'datos/comprobar-estado'
  ) {
    return MAX_DATOS_BYTES;
  }
  return MAX_RESPUESTA_PANEL_BYTES;
}
