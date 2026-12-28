/**
 * @typedef {ExtendableEvent & { tag: string }} EventoDeSincronizacion
 */

import './reparar.js';
import { BASE, COPIA, GUARDABLES, HUELLAS } from './catalogo.js';
import { CARPETAS_COMPROBADAS, desdeLoComprobado, noEstaComprobado, RUTA_DE_LOS_PAQUETES } from './comprobado.js';
import { activarVersion } from './copia.js';
import { instalarVersion } from './no-coincide.js';
import {
  desdeLaCopiaDelPaquete,
  PREPARAR_PAQUETE,
  prepararPaquete,
  RUTA_DEL_PAQUETE,
  responderPaquete,
} from './paquete.js';
import { claveDeCopia, esDeLaWeb, esNavegacionRecorrido, rutaEsEntradaRecorrido } from './politica.js';
import { recuperarYResponderPaquete } from './recuperar-control.js';
import { REPARAR_COPIA, repararCopiaEnSuTurno } from './reparar.js';
import { ACTIVAR_VERSION_NUEVA, seccionPublicaDePeticion } from './secciones.js';
import { ACTUALIZACION_PERIODICA, actualizarEnSegundoPlano, PRECARGAR_PAQUETE } from './segundo-plano.js';
import { responderDesdeLaCopia, responderEntradaDelRecorrido, responderSeccion } from './servir.js';

self.addEventListener('install', (evento) => {
  evento.waitUntil(instalarVersion());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(activarVersion());
});

self.addEventListener('message', (evento) => {
  if (evento.data?.type === ACTIVAR_VERSION_NUEVA) {
    evento.waitUntil(self.skipWaiting());
  }
  if (evento.data?.type === PREPARAR_PAQUETE) {
    const responder = evento.data?.recuperarControl === true ? recuperarYResponderPaquete : responderPaquete;
    evento.waitUntil(responder(evento.source, evento.data?.revisar === true));
  }
  if (evento.data?.type === PRECARGAR_PAQUETE) {
    evento.waitUntil(prepararPaquete());
  }
  if (evento.data?.type === REPARAR_COPIA) {
    evento.waitUntil(repararCopiaEnSuTurno(evento.source, evento.data.id));
  }
});

self.addEventListener('periodicsync', (evento) => {
  const sincronizacion = /** @type {EventoDeSincronizacion} */ (evento);
  if (sincronizacion.tag === ACTUALIZACION_PERIODICA) {
    sincronizacion.waitUntil(actualizarEnSegundoPlano());
  }
});

/** @param {URL} url @param {string | undefined} seccion */
const esEntradaSinNavegar = (url, seccion) =>
  seccion === 'recorrido' && rutaEsEntradaRecorrido(url.pathname.slice(BASE.pathname.length));

/** @param {Request} peticion @param {URL} url @param {string | undefined} seccion */
function fueraDeLaCopia(peticion, url, seccion) {
  const abierta =
    url.origin === BASE.origin &&
    url.pathname === `${BASE.pathname}encuesta.html` &&
    url.searchParams.get('modo') === 'abierta';
  return abierta || esEntradaSinNavegar(url, seccion) || (!seccion && !esDeLaWeb(peticion, url, BASE));
}

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request;
  const url = new URL(peticion.url);
  if (esNavegacionRecorrido(peticion, url, BASE)) {
    evento.respondWith(responderEntradaDelRecorrido(evento, url));
    return;
  }
  const seccion = seccionPublicaDePeticion(peticion, url);
  if (fueraDeLaCopia(peticion, url, seccion)) {
    return;
  }
  const clave = claveDeCopia(url, BASE);
  if (peticion.mode === 'navigate') {
    evento.respondWith(
      Reflect.get(globalThis, 'navegarSegunPortal')(evento, {
        clave,
        seccion,
        url,
        portada: url.pathname === BASE.pathname,
        copia: caches.open(COPIA),
        seccionada: responderSeccion,
        publica: responderDesdeLaCopia,
      }),
    );
    return;
  }
  if (seccion) {
    evento.respondWith(responderSeccion(clave, seccion));
    return;
  }
  if (HUELLAS.has(clave) || CARPETAS_COMPROBADAS.some((carpeta) => url.pathname.startsWith(carpeta))) {
    evento.respondWith(desdeLoComprobado(clave));
    return;
  }
  if (url.pathname.startsWith(RUTA_DE_LOS_PAQUETES)) {
    const version = RUTA_DEL_PAQUETE.exec(url.pathname.slice(BASE.pathname.length))?.[1];
    evento.respondWith(version === undefined ? noEstaComprobado(clave) : desdeLaCopiaDelPaquete(clave, version));
    return;
  }
  if (!GUARDABLES.has(clave)) {
    return;
  }
  evento.respondWith(responderDesdeLaCopia(evento, clave, false));
});
