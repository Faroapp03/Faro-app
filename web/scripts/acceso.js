import { CABECERA_CONTRATO, CONTRATO_API } from './protocolo-web.js';

export const MARCA_ACCESO = 'acceso';
const RENOVAR = 'renovar';
const SALUD = new URL('../api/salud', import.meta.url);
const PLAZO_SALUD_MS = 10_000;
const MAX_BYTES_SALUD = 16_384;
const NO_AUTORIZADO = 401;
const PROHIBIDO = 403;
/**
 * @type {readonly number[]}
 */
export const SIN_SESION = Object.freeze([NO_AUTORIZADO, PROHIBIDO]);

/**
 * @param {Response} respuesta
 * @returns {boolean}
 */
function pareceSinSesion(respuesta) {
  return respuesta.type === 'opaqueredirect' || SIN_SESION.includes(respuesta.status);
}

/**
 * @returns {boolean}
 */
function quitarLaMarca() {
  const direccion = new URL(location.href);
  if (!direccion.searchParams.has(MARCA_ACCESO)) {
    return false;
  }
  direccion.searchParams.delete(MARCA_ACCESO);
  history.replaceState(history.state, '', direccion);
  return true;
}

/**
 * @returns {Promise<Response | null>}
 */
async function preguntarALaApi() {
  try {
    const respuesta = await fetch(SALUD, {
      headers: { [CABECERA_CONTRATO]: String(CONTRATO_API) },
      redirect: 'manual',
      cache: 'no-store',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(PLAZO_SALUD_MS),
    });
    if (!pareceSinSesion(respuesta)) {
      await terminarRespuesta(respuesta);
    }
    return respuesta;
  } catch {
    return null;
  }
}

/**
 * @param {Response} respuesta
 */
async function terminarRespuesta(respuesta) {
  if (!respuesta.body) {
    return;
  }
  const lector = respuesta.body.getReader();
  let total = 0;
  let completo = false;
  try {
    for (;;) {
      const parte = await lector.read();
      if (parte.done) {
        completo = true;
        return;
      }
      total += parte.value.byteLength;
      if (total > MAX_BYTES_SALUD) {
        throw new RangeError('Respuesta de salud excedida');
      }
    }
  } finally {
    try {
      if (!completo) {
        void lector.cancel().catch(() => {});
      }
    } finally {
      lector.releaseLock();
    }
  }
}

/**
 * @returns {Promise<void>}
 */
export async function comprobarAcceso() {
  const veniaDeRenovar = quitarLaMarca();
  if (veniaDeRenovar || !navigator.serviceWorker?.controller) {
    return;
  }
  const respuesta = await preguntarALaApi();
  if (!respuesta || !pareceSinSesion(respuesta)) {
    return;
  }
  const direccion = new URL(location.href);
  direccion.searchParams.set(MARCA_ACCESO, RENOVAR);
  location.replace(direccion);
}
