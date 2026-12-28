import { esObjeto } from '../json.js';
import { MotorQueNoCoincide, pedirAlMotorLocal } from '../motor-local/cliente.js';
import {
  ERROR_MOTOR_QUE_NO_COINCIDE,
  ERRORES_DEL_MOTOR,
  ErrorFaro,
  errorDeCancelacion,
  errorDeLaRespuesta,
  problemaDe,
} from '../recorrido/api/errores.js';
import { API, CABECERAS, senalDeCancelacion } from '../recorrido/api/transporte.js';
import { antesDeQueNoCoincida } from '../recorrido/instalacion-que-no-coincide.js';
import { traducible } from '../textos.js';
import { CodigoNoValido, comprobarFecha, decodificar } from './formato.js';

/** @import { Resultado } from './formato.js' */
/** @import { Entrada, TareaEntrada } from '../../../src/dominio/tipos-entrada.ts' */

const PETICION_INCORRECTA = 400;
const NO_ENCONTRADO = 404;
const CIFRAS_DEL_GRUPO = 4;

/**
 * @param {string} ruta
 * @param {unknown} cuerpo
 * @param {AbortSignal} signal
 * @returns {Promise<unknown>}
 */
async function alMotor(ruta, cuerpo, signal) {
  signal.throwIfAborted();
  const opciones = cuerpo === undefined ? {} : { method: 'POST', body: JSON.stringify(cuerpo) };
  const peticion = pedirAlMotorLocal(`${API}${ruta}`, { headers: CABECERAS, ...opciones, signal });
  const respuesta = await antesDeQueNoCoincida(peticion).catch(falloDelMotor);
  signal.throwIfAborted();
  if (respuesta.status === PETICION_INCORRECTA) {
    await falloDelRelojAtrasado(respuesta);
  }
  if (respuesta.status === NO_ENCONTRADO || respuesta.status === PETICION_INCORRECTA) {
    throw new CodigoNoValido(`${ruta}: ${respuesta.status}`);
  }
  if (!respuesta.ok) {
    throw new Error(`${ruta}: ${respuesta.status}`);
  }
  return respuesta.json();
}

/**
 * @param {Response} respuesta
 * @returns {Promise<void>}
 */
async function falloDelRelojAtrasado(respuesta) {
  const cuerpo = await respuesta.json().catch(() => null);
  if (esObjeto(cuerpo) && problemaDe(cuerpo) === ERRORES_DEL_MOTOR.RELOJ_ATRASADO) {
    throw errorDeLaRespuesta(respuesta.status, cuerpo);
  }
}

/**
 * @param {unknown} error
 * @returns {never}
 */
function falloDelMotor(error) {
  if (error instanceof MotorQueNoCoincide) {
    throw new ErrorFaro(traducible(ERROR_MOTOR_QUE_NO_COINCIDE), 0, {});
  }
  throw error;
}

/** @param {string} isco08 @param {'es' | 'ca'} idioma @param {AbortSignal} signal */
function fichaDe(isco08, idioma, signal) {
  return alMotor(
    `/grupos/${encodeURIComponent(isco08)}${idioma === 'es' ? '' : `?idioma=${idioma}`}`,
    undefined,
    signal,
  );
}

/** @param {unknown} valor */
function objeto(valor) {
  return typeof valor === 'object' && valor !== null ? /** @type {Record<string, unknown>} */ (valor) : null;
}

/** @param {unknown} valor */
function objetos(valor) {
  return Array.isArray(valor) ? valor.map(objeto).filter((elemento) => elemento !== null) : [];
}

/**
 * @param {Record<string, unknown> | undefined} oficial
 * @param {'es' | 'ca'} idioma
 * @returns {unknown}
 */
function nombreOficial(oficial, idioma) {
  if (oficial?.corto) {
    return oficial[`corto_${idioma}`] ?? oficial.corto;
  }
  return oficial?.[`texto_${idioma}`] ?? oficial?.texto_es ?? oficial?.texto_en;
}

/**
 * @param {Resultado} resultado
 * @param {AbortSignal} signal
 * @returns {Promise<Entrada & { idioma: 'es' | 'ca' }>}
 */
async function cuerpoComprobado(resultado, signal) {
  signal.throwIfAborted();
  const grupos = [resultado.isco08, resultado.isco08Secundario].filter((grupo) => typeof grupo === 'string');
  /** @type {Map<string, unknown>} */
  const fichas = new Map();
  for (const grupo of grupos) {
    fichas.set(grupo, await fichaDe(grupo, resultado.idioma, signal));
  }
  return cuerpoDelResultado(resultado, fichas);
}

/**
 * @param {Resultado} resultado
 * @param {Map<string, unknown>} fichas
 * @returns {TareaEntrada[]}
 */
export function tareasComprobadas(resultado, fichas) {
  return resultado.tareas.map(({ tareaOit, tiempo }, i) => {
    const oficial = objetos(objeto(fichas.get(tareaOit.slice(0, CIFRAS_DEL_GRUPO)))?.tareas).find(
      (tarea) => tarea.id === tareaOit,
    );
    const texto = nombreOficial(oficial, resultado.idioma);
    if (typeof texto !== 'string' || !texto.trim()) {
      throw new CodigoNoValido(`tarea ${tareaOit}`);
    }
    return { id: `t${i + 1}`, texto: texto.trim(), tiempo, referencia: { tareaOit, relacion: 'propia' } };
  });
}

/**
 * @param {Resultado} resultado
 * @param {Map<string, unknown>} fichas
 * @returns {Entrada & { idioma: 'es' | 'ca' }}
 */
export function cuerpoDelResultado(resultado, fichas) {
  const ocupaciones = objetos(objeto(fichas.get(resultado.isco08))?.ocupaciones);
  if (resultado.ocupacionEsco && !ocupaciones.some((ocupacion) => ocupacion.esco === resultado.ocupacionEsco)) {
    throw new CodigoNoValido('ocupación ESCO');
  }
  return {
    isco08: resultado.isco08,
    ...(resultado.ocupacionEsco ? { ocupacionEsco: resultado.ocupacionEsco } : {}),
    ...(resultado.isco08Secundario ? { isco08Secundario: resultado.isco08Secundario } : {}),
    ...(resultado.grupoPropuestoPorIa ? { grupoPropuestoPorIa: true } : {}),
    ...(resultado.sinIa ? { sinIa: true } : {}),
    fecha: resultado.fecha,
    tareas: tareasComprobadas(resultado, fichas),
    idioma: resultado.idioma,
  };
}

/**
 * @param {string} codigo
 * @param {{ signal?: AbortSignal, relojDelDispositivo?: boolean }} [opciones]
 * @returns {Promise<{ html: string, resultado: Resultado }>}
 */
export async function informeDelCodigo(codigo, { signal = senalDeCancelacion(), relojDelDispositivo = false } = {}) {
  try {
    signal.throwIfAborted();
    const resultado = decodificar(codigo);
    comprobarFecha(resultado);
    const cuerpo = await cuerpoComprobado(resultado, signal);
    const ruta = relojDelDispositivo ? '/informe?formato=breve&reloj=dispositivo' : '/informe?formato=breve';
    const html = objeto(await alMotor(ruta, cuerpo, signal))?.html;
    signal.throwIfAborted();
    if (typeof html !== 'string' || !html) {
      throw new Error('/informe: sin HTML');
    }
    return { html, resultado };
  } catch (error) {
    if (signal.aborted) {
      throw errorDeCancelacion();
    }
    throw error;
  }
}
