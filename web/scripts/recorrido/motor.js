import { esObjeto } from '../json.js';
import { MotorBloqueado, MotorQueNoCoincide, pedirAlMotorLocal } from '../motor-local/cliente.js';
import { ServiceWorkerNoDisponible, SinServiceWorker } from '../paquete-sin-conexion.js';
import { traducible } from '../textos.js';
import {
  ERROR_DE_ARRANQUE,
  ERROR_MOTOR_QUE_NO_COINCIDE,
  ERROR_SERVICE_WORKER_NO_DISPONIBLE,
  ERROR_SIN_SERVICE_WORKER,
  ErrorFaro,
} from './api/errores.js';
import { antesDeQueNoCoincida } from './instalacion-que-no-coincide.js';
import { detenerLaPreparacion } from './preparacion.js';

export class MotorNoListo extends Error {
  /** @override */
  name = 'MotorNoListo';
}

class RespuestaInvalida extends Error {
  /** @override */
  name = 'RespuestaInvalida';
}

/** @typedef {'paso' | 'buscar' | 'familias' | 'familia' | 'resultado' | 'enlazar'} Operacion */

/** @param {unknown} error */
function clasificarFallo(error) {
  if (error instanceof ErrorFaro) {
    detenerLaPreparacion();
    return error;
  }
  if (error instanceof ServiceWorkerNoDisponible) {
    detenerLaPreparacion();
    return new ErrorFaro(traducible(ERROR_SERVICE_WORKER_NO_DISPONIBLE), 0, {});
  }
  if (error instanceof SinServiceWorker) {
    detenerLaPreparacion();
    return new ErrorFaro(traducible(ERROR_SIN_SERVICE_WORKER), 0, {});
  }
  if (error instanceof MotorQueNoCoincide) {
    detenerLaPreparacion();
    return new ErrorFaro(traducible(ERROR_MOTOR_QUE_NO_COINCIDE), 0, {});
  }
  if (error instanceof MotorBloqueado) {
    return new ErrorFaro(traducible(ERROR_DE_ARRANQUE), 0, {});
  }
  return new MotorNoListo('El motor del dispositivo no ha podido responder', { cause: error });
}

/**
 * @param {Operacion} operacion
 * @param {Record<string, unknown>} cuerpo
 * @param {AbortSignal} [senal]
 * @param {import('../motor-local/cliente.js').AvisosDeLaCopia} [avisos]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function pedir(operacion, cuerpo, senal, avisos = {}) {
  /** @type {Response} */
  let respuesta;
  try {
    const peticion = pedirAlMotorLocal(
      new URL(`local/recorrido-v2/${operacion}`, document.baseURI).href,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(cuerpo),
        ...(senal ? { signal: senal } : {}),
      },
      avisos,
    );
    respuesta = await antesDeQueNoCoincida(peticion);
  } catch (error) {
    if (senal?.aborted) {
      throw error;
    }
    throw clasificarFallo(error);
  }
  /** @type {unknown} */
  const datos = await respuesta.json().catch(() => null);
  if (!respuesta.ok || !esObjeto(datos)) {
    throw new RespuestaInvalida(`El motor ha respondido ${respuesta.status} a ${operacion}`);
  }
  return datos;
}
