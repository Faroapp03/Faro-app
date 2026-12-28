import { camposDe, esObjeto } from '../../json.js';
import { MotorBloqueado, MotorQueNoCoincide, pedirAlMotorLocal } from '../../motor-local/cliente.js';
import { CABECERA_CONTRATO, CONTRATO_API } from '../../protocolo-web.js';
import { traducible } from '../../textos.js';
import { antesDeQueNoCoincida } from '../instalacion-que-no-coincide.js';
import { limpiarTareaLocal, minimizarParaEnviar, RutaSinFiltro } from '../minimizar.js';
import {
  ERROR_DE_ARRANQUE,
  ERROR_DE_PLAZO,
  ERROR_DEL_MOTOR_LOCAL,
  ERROR_GENERICO,
  ERROR_MOTOR_QUE_NO_COINCIDE,
  ERROR_SIN_LIMPIEZA,
  ErrorFaro,
  errorDeCancelacion,
  errorDeLaRespuesta,
} from './errores.js';

/** @import { CuerpoDeLaApi } from '../traduccion-api.js' */

const ESTADO_CONFLICTO = 409;

export const API = '/api';
const TIEMPO_MAXIMO_MS = 60_000;
export const CABECERAS = Object.freeze({
  accept: 'application/json',
  'content-type': 'application/json',
  [CABECERA_CONTRATO]: String(CONTRATO_API),
});
/** @type {RequestMode} */
const MODO = 'same-origin';

/**
 * @typedef {Record<string, unknown>} CuerpoDePeticion
 */
/**
 * @param {unknown} error
 * @param {string} nombre
 * @returns {boolean}
 */
function esDomException(error, nombre) {
  return error instanceof DOMException && error.name === nombre;
}

/**
 * @param {unknown} error
 * @returns {never}
 */
function falloDelMotorLocal(error) {
  if (!(error instanceof TypeError)) {
    throw error;
  }
  if (error instanceof MotorQueNoCoincide) {
    console.error('Faro: el motor del dispositivo no es el de esta versión.', error);
    throw new ErrorFaro(traducible(ERROR_MOTOR_QUE_NO_COINCIDE), 0);
  }
  if (error instanceof MotorBloqueado) {
    console.error('Faro: el motor del dispositivo no ha arrancado.', error);
    throw new ErrorFaro(traducible(ERROR_DE_ARRANQUE), 0);
  }
  console.error('Faro: el motor del dispositivo no ha podido responder.', error);
  throw new ErrorFaro(traducible(ERROR_DEL_MOTOR_LOCAL), 0);
}

/**
 * @param {unknown} error
 * @returns {never}
 */
function rutaSinFiltro(error) {
  if (!(error instanceof RutaSinFiltro)) {
    throw error;
  }
  console.error('Faro: una petición no ha salido porque su ruta no está en el filtro de datos personales.', error);
  throw new ErrorFaro(ERROR_GENERICO, 0);
}

/**
 * @param {unknown} error
 * @returns {ErrorFaro}
 */
function errorSinRespuesta(error) {
  if (esDomException(error, 'TimeoutError')) {
    return new ErrorFaro(traducible(ERROR_DE_PLAZO), 0);
  }
  if (esDomException(error, 'AbortError')) {
    return errorDeCancelacion();
  }
  console.warn('Faro: el motor del dispositivo no ha respondido.', error);
  return new ErrorFaro(traducible(ERROR_DEL_MOTOR_LOCAL), 0);
}

let cancelacion = new AbortController();
/**
 * @returns {void}
 */
export function cancelarPeticiones() {
  cancelacion.abort();
  cancelacion = new AbortController();
}

/** @returns {AbortSignal} */
export function senalDeCancelacion() {
  return cancelacion.signal;
}

/**
 * @param {CuerpoDePeticion | undefined} cuerpo
 * @param {AbortSignal} signal
 * @returns {RequestInit}
 */
function opcionesDePeticion(cuerpo, signal) {
  const comunes = { signal, mode: MODO, headers: CABECERAS };
  if (cuerpo === undefined) {
    return comunes;
  }
  return { ...comunes, method: 'POST', body: JSON.stringify(cuerpo) };
}

/**
 * @param {AbortSignal} signal
 */
function comprobarCancelacion(signal) {
  signal.throwIfAborted();
}

/**
 * @template T
 * @param {(signal: AbortSignal) => Promise<T>} trabajo
 * @param {AbortSignal} signal
 * @returns {Promise<T>}
 */
function esperarConSenal(trabajo, signal) {
  return new Promise((resolve, reject) => {
    const retirar = () => signal.removeEventListener('abort', abortar);
    const abortar = () => {
      retirar();
      reject(signal.reason);
    };
    signal.addEventListener('abort', abortar, { once: true });
    if (signal.aborted) {
      abortar();
      return;
    }
    void Promise.resolve()
      .then(() => {
        comprobarCancelacion(signal);
        return trabajo(signal);
      })
      .then(
        (valor) => {
          retirar();
          resolve(valor);
        },
        (error) => {
          retirar();
          reject(error);
        },
      );
  });
}

/**
 * @template T
 * @param {(signal: AbortSignal) => Promise<T>} trabajo
 * @param {AbortSignal} retirada
 * @returns {Promise<T>}
 */
function conPlazoDelRecorrido(trabajo, retirada) {
  const terminada = new AbortController();
  const plazo = AbortSignal.any([retirada, AbortSignal.timeout(TIEMPO_MAXIMO_MS), terminada.signal]);
  return esperarConSenal(trabajo, plazo).finally(() => terminada.abort());
}

/**
 * @param {string} texto
 * @returns {ReturnType<typeof limpiarTareaLocal>}
 */
export async function limpiarTareaDelRecorrido(texto) {
  try {
    return await conPlazoDelRecorrido((signal) => limpiarTareaLocal(texto, signal), cancelacion.signal);
  } catch (error) {
    throw error instanceof ErrorFaro ? error : errorSinRespuesta(error);
  }
}

/**
 * @type {Readonly<Record<string, (datos: CuerpoDeLaApi) => boolean>>}
 */
const RESPUESTAS_VALIDAS = Object.freeze({
  '/informe': (datos) => typeof datos.html === 'string' && datos.html.length > 0,
  '/grupos': (datos) => Array.isArray(datos.hijos),
});

/** @param {CuerpoDeLaApi} datos @returns {boolean} */
function fichaValida(datos) {
  return (
    typeof datos.isco08 === 'string' &&
    typeof datos.titulo === 'string' &&
    Array.isArray(datos.tareas) &&
    Array.isArray(datos.ocupaciones)
  );
}

/**
 * @param {string} ruta
 * @returns {((datos: CuerpoDeLaApi) => boolean) | null}
 */
function comprobacionDeRespuesta(ruta) {
  const consulta = ruta.indexOf('?');
  const camino = consulta < 0 ? ruta : ruta.slice(0, consulta);
  return RESPUESTAS_VALIDAS[camino] ?? (camino.startsWith('/grupos/') ? fichaValida : null);
}

/**
 * @param {Response} respuesta
 * @param {string} ruta
 * @returns {Promise<CuerpoDeLaApi>}
 */
async function leerRespuesta(respuesta, ruta) {
  /** @type {unknown} */
  let datos;
  try {
    datos = await respuesta.json();
  } catch (error) {
    if (esDomException(error, 'AbortError') || esDomException(error, 'TimeoutError')) {
      throw error;
    }
    throw new ErrorFaro(ERROR_GENERICO, respuesta.status);
  }
  if (!esObjeto(datos)) {
    throw new ErrorFaro(ERROR_GENERICO, respuesta.status);
  }
  const cuerpo = camposDe(datos);
  const contrato = respuesta.headers.get(CABECERA_CONTRATO);
  if (contrato && contrato !== String(CONTRATO_API)) {
    throw new ErrorFaro(traducible('recorrido.error.actualizar'), ESTADO_CONFLICTO);
  }
  const validar = comprobacionDeRespuesta(ruta);
  if (respuesta.ok && validar && !validar(cuerpo)) {
    throw new ErrorFaro(ERROR_GENERICO, respuesta.status);
  }
  return cuerpo;
}

/**
 * @param {string} ruta
 * @param {CuerpoDePeticion | undefined} cuerpo
 * @param {AbortSignal} signal
 * @returns {Promise<{ respuesta: Response, datos: CuerpoDeLaApi }>}
 */
async function enviar(ruta, cuerpo, signal) {
  comprobarCancelacion(signal);
  return conPlazoDelRecorrido(async (plazo) => {
    comprobarCancelacion(plazo);
    const salida = await minimizarParaEnviar(ruta, cuerpo).catch(rutaSinFiltro);
    comprobarCancelacion(plazo);
    if (!salida) {
      throw new ErrorFaro(traducible(ERROR_SIN_LIMPIEZA), 0);
    }
    const peticion = pedirAlMotorLocal(`${API}${ruta}`, opcionesDePeticion(salida.cuerpo, plazo));
    const respuesta = await antesDeQueNoCoincida(peticion).catch(falloDelMotorLocal);
    const datos = await leerRespuesta(respuesta, ruta);
    comprobarCancelacion(plazo);
    return { respuesta, datos: salida.conAviso(datos) };
  }, signal);
}

/**
 * @param {string} ruta
 * @param {CuerpoDePeticion} [cuerpo]
 * @returns {Promise<CuerpoDeLaApi>}
 */
export async function pedir(ruta, cuerpo) {
  const retirada = cancelacion.signal;
  try {
    const { respuesta, datos } = await enviar(ruta, cuerpo, retirada);
    if (respuesta.ok) {
      return datos;
    }
    throw errorDeLaRespuesta(respuesta.status, datos);
  } catch (error) {
    throw error instanceof ErrorFaro ? error : errorSinRespuesta(error);
  }
}
