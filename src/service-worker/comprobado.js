import './paquete.js';
import { BASE, COPIA, HUELLAS, urlDe } from './catalogo.js';
import { VERSION } from './generado.js';
import { sha256 } from './paquete.js';
import { borrarLaProvisionalSinUso } from './reparar.js';

const CARPETAS_COMPROBADAS = ['motor/', 'firmas/', 'scripts/motor-local/', 'scripts/firmas/', 'terceros/noble/'].map(
  (carpeta) => new URL(carpeta, BASE).pathname,
);
const RUTA_DE_LOS_PAQUETES = new URL('paquete/', BASE).pathname;
const SONDA_DEL_MOTOR = urlDe('motor/copia-comprobada.json');
const SIN_GUARDAR = { 'cache-control': 'no-store' };
/**
 * @type {Set<string>}
 */
const NO_COINCIDEN = new Set();
const LA_COPIA_HA_CAMBIADO = 500;
const NO_ES_DE_ESTA_VERSION = 'El archivo del motor del dispositivo no es el de esta versión.';
const LE_FALTA_A_LA_COPIA = 'El archivo del motor del dispositivo falta en la copia guardada.';

/**
 * @param {string} clave
 * @param {string} [motivo]
 * @returns {Response}
 */
function noEstaComprobado(clave, motivo = 'no está en la copia comprobada') {
  console.warn(`Faro: el motor del dispositivo no está listo: ${clave} ${motivo}.`);
  return new Response('El motor del dispositivo no está listo.', {
    status: 503,
    headers: { 'content-type': 'text/plain; charset=utf-8', ...SIN_GUARDAR },
  });
}

/**
 * @param {string} clave
 * @param {string} [cuerpo]
 * @returns {Response}
 */
function noEsDeEstaVersion(clave, cuerpo = NO_ES_DE_ESTA_VERSION) {
  NO_COINCIDEN.add(clave);
  console.warn(`Faro: el motor del dispositivo no se puede usar: ${clave}: ${cuerpo}`);
  return new Response(cuerpo, {
    status: LA_COPIA_HA_CAMBIADO,
    headers: { 'content-type': 'text/plain; charset=utf-8', ...SIN_GUARDAR },
  });
}

/**
 * @param {string} clave
 * @returns {Promise<Response>}
 */
async function desdeLoComprobado(clave) {
  if (clave === SONDA_DEL_MOTOR) {
    if (NO_COINCIDEN.size === 0) {
      void borrarLaProvisionalSinUso();
    }
    return new Response(JSON.stringify({ version: VERSION, noCoincide: NO_COINCIDEN.size > 0 }), {
      headers: { 'content-type': 'application/json; charset=utf-8', ...SIN_GUARDAR },
    });
  }
  const huella = HUELLAS.get(clave);
  const guardada = huella && (await caches.match(clave, { cacheName: COPIA }));
  if (!guardada) {
    return huella ? noEsDeEstaVersion(clave, LE_FALTA_A_LA_COPIA) : noEstaComprobado(clave);
  }
  const servida = guardada.clone();
  if ((await sha256(await guardada.arrayBuffer())) !== huella) {
    return noEsDeEstaVersion(clave);
  }
  NO_COINCIDEN.delete(clave);
  return servida;
}

export { CARPETAS_COMPROBADAS, desdeLoComprobado, NO_COINCIDEN, noEstaComprobado, RUTA_DE_LOS_PAQUETES, SIN_GUARDAR };
