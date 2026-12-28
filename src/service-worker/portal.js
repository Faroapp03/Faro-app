import { ESTADOS_SIN_SESION, modoDeLaInstalacion, pasaAPrivada, revisarSiVuelveAPublica } from './modo.js';
import { HTTP_SECCIONES, paginaDeEstado } from './secciones.js';

Object.assign(globalThis, {
  /**
   * @param {FetchEvent} evento
   * @param {{clave: string, seccion: string | undefined, url: URL, portada: boolean, copia: Promise<Cache>,
   * seccionada: (clave: string, seccion: any, navegacion: boolean) => Promise<Response>,
   * publica: (evento: FetchEvent, clave: string, navegacion: boolean) => Promise<Response>}} opciones
   * @returns {Promise<Response>}
   */
  async navegarSegunPortal(evento, opciones) {
    const { clave, seccion, url, portada, seccionada, publica } = opciones;
    const copia = await opciones.copia;
    if ((await modoDeLaInstalacion(copia)) !== 'publica' || (await pasaAPrivada(evento, copia))) {
      try {
        const respuesta = await fetch(evento.request);
        revisarSiVuelveAPublica(evento, copia, respuesta);
        return respuesta;
      } catch {
        return paginaDeEstado(HTTP_SECCIONES.noDisponible, 'acceso-sin-conexion');
      }
    }
    if (seccion) {
      return seccionada(clave, seccion, true);
    }
    if (portada || url.searchParams.has('acceso')) {
      try {
        const respuesta = await fetch(evento.request);
        if (portada || respuesta.type === 'opaqueredirect' || ESTADOS_SIN_SESION.includes(respuesta.status)) {
          return respuesta;
        }
      } catch {}
    }
    return publica(evento, clave, true);
  },
});
