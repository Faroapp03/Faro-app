import { RAIZ_DE_LOS_PROBLEMAS } from '../../protocolo-web.js';
import { esTraducible, resolver, traducible } from '../../textos.js';

/** @import { Parte } from '../../textos.js' */
/** @import { Aviso, CuerpoDeLaApi } from '../traduccion-api.js' */

const CANCELADA = 'cancelada';
export const ERROR_GENERICO = traducible('recorrido.error.generico');
export const ERROR_SIN_LIMPIEZA = 'recorrido.error.sin-limpieza';
export const ERROR_DE_PLAZO = 'recorrido.error.tarda';
export const ERROR_DEL_MOTOR_LOCAL = 'recorrido.error.motor-local';
export const ERROR_MOTOR_QUE_NO_COINCIDE = 'recorrido.error.motor-no-coincide';
export const ERROR_INSTALACION_QUE_NO_COINCIDE = 'recorrido.error.instalacion-no-coincide';
export const ERROR_DE_ARRANQUE = 'recorrido.error.bloqueo';
export const ERROR_SIN_SERVICE_WORKER = 'recorrido.error.sin-service-worker';
export const ERROR_SERVICE_WORKER_NO_DISPONIBLE = 'recorrido.error.service-worker-no-disponible';
export const ERROR_SIN_DATOS = 'recorrido.error.sin-datos';

export const ERRORES_DEL_MOTOR = Object.freeze({
  SALIDA_INVALIDA: 'salida_invalida',
  RELOJ_ATRASADO: 'reloj_atrasado',
});
export const ERROR_RELOJ_ATRASADO = 'recorrido.error.reloj-atrasado';

/**
 * @typedef {Object} DatosDelMotivo
 * @property {string} clave
 * @property {boolean} reintentable
 * @property {boolean} delTexto
 * @property {boolean} sinAporteInferido
 */
export const MOTIVOS_DE_FALLO = Object.freeze(
  /** @satisfies {Record<string, DatosDelMotivo>} */ ({
    salida: {
      clave: 'recorrido.motivo.salida',
      reintentable: true,
      delTexto: false,
      sinAporteInferido: false,
    },
    contenido: {
      clave: 'recorrido.motivo.contenido',
      reintentable: false,
      delTexto: true,
      sinAporteInferido: false,
    },
    sinReferencias: {
      clave: 'recorrido.motivo.sin-referencias',
      reintentable: false,
      delTexto: false,
      sinAporteInferido: false,
    },
    sinEstimacionAcreditada: {
      clave: 'recorrido.motivo.sin-estimacion-acreditada',
      reintentable: false,
      delTexto: false,
      sinAporteInferido: true,
    },
    tarda: {
      clave: 'recorrido.motivo.tarda',
      reintentable: true,
      delTexto: false,
      sinAporteInferido: false,
    },
    sinLimpieza: {
      clave: 'recorrido.motivo.sin-limpieza',
      reintentable: false,
      delTexto: false,
      sinAporteInferido: false,
    },
    sinServiceWorker: {
      clave: 'recorrido.motivo.otro',
      reintentable: false,
      delTexto: false,
      sinAporteInferido: false,
    },
    motorQueNoCoincide: {
      clave: 'recorrido.motivo.otro',
      reintentable: false,
      delTexto: false,
      sinAporteInferido: false,
    },
    otro: {
      clave: 'recorrido.motivo.otro',
      reintentable: true,
      delTexto: false,
      sinAporteInferido: false,
    },
  }),
);

/** @typedef {keyof typeof MOTIVOS_DE_FALLO} MotivoDeFallo */

/**
 * @typedef {Object} SignificadoDelError
 * @property {string} clave
 * @property {MotivoDeFallo} motivo
 */
/**
 * @typedef {SignificadoDelError & { codigo: number, problema?: string }} RespuestaDeError
 */

/**
 * @type {readonly RespuestaDeError[]}
 */
const RESPUESTAS_DE_ERROR = Object.freeze([
  { codigo: 400, problema: ERRORES_DEL_MOTOR.RELOJ_ATRASADO, clave: ERROR_RELOJ_ATRASADO, motivo: 'otro' },
  { codigo: 400, clave: 'recorrido.error.formato', motivo: 'otro' },
  { codigo: 409, clave: 'recorrido.error.actualizar', motivo: 'otro' },
  { codigo: 422, clave: 'recorrido.error.contenido', motivo: 'contenido' },
  {
    codigo: 502,
    problema: ERRORES_DEL_MOTOR.SALIDA_INVALIDA,
    clave: 'recorrido.error.sin-resultado',
    motivo: 'salida',
  },
  { codigo: 504, clave: ERROR_DE_PLAZO, motivo: 'tarda' },
]);

/**
 * @param {unknown} valor
 * @returns {valor is Aviso}
 */
function esAviso(valor) {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    'tipo' in valor &&
    typeof valor.tipo === 'string' &&
    'texto' in valor &&
    typeof valor.texto === 'string'
  );
}

/** @type {SignificadoDelError} */
const ERROR_SIN_CLASIFICAR = { clave: 'recorrido.error.generico', motivo: 'otro' };

/**
 * @param {number} codigo
 * @param {CuerpoDeLaApi} datos
 * @returns {SignificadoDelError}
 */
function respuestaDeError(codigo, datos) {
  const problema = problemaDe(datos);
  const fila = RESPUESTAS_DE_ERROR.find(
    (candidata) => candidata.codigo === codigo && (!candidata.problema || candidata.problema === problema),
  );
  return fila ?? ERROR_SIN_CLASIFICAR;
}

/**
 * @param {unknown} error
 * @returns {SignificadoDelError | null}
 */
function respuestaDelFallo(error) {
  if (!(error instanceof ErrorFaro) || typeof error.codigo !== 'number' || error.codigo === 0) {
    return null;
  }
  return respuestaDeError(error.codigo, error.datos);
}

/**
 * @param {CuerpoDeLaApi} datos
 * @returns {string}
 */
export function problemaDe(datos) {
  const tipo = datos.type;
  return typeof tipo === 'string' && tipo.startsWith(RAIZ_DE_LOS_PROBLEMAS)
    ? tipo.slice(RAIZ_DE_LOS_PROBLEMAS.length)
    : '';
}

export class ErrorFaro extends Error {
  /** @param {Parte} explicacion @param {number | typeof CANCELADA} codigo @param {CuerpoDeLaApi} [datos] */
  constructor(explicacion, codigo, datos = {}) {
    super(resolver(explicacion));
    /** @readonly @type {Parte} */
    this.explicacion = explicacion;
    /** @readonly @type {number | typeof CANCELADA} */
    this.codigo = codigo;
    /** @readonly @type {CuerpoDeLaApi} */
    this.datos = datos;
  }
}

/**
 * @param {number} codigo
 * @param {CuerpoDeLaApi} datos
 * @returns {ErrorFaro}
 */
export function errorDeLaRespuesta(codigo, datos) {
  const { clave } = respuestaDeError(codigo, datos);
  return new ErrorFaro(traducible(clave), codigo, datos);
}

/**
 * @param {unknown} error
 * @returns {error is ErrorFaro}
 */
export function esCancelacion(error) {
  return error instanceof ErrorFaro && error.codigo === CANCELADA;
}

/**
 * @returns {ErrorFaro}
 */
export function errorDeCancelacion() {
  return new ErrorFaro(traducible('recorrido.error.cancelada'), CANCELADA);
}

/**
 * @type {ReadonlyMap<string, MotivoDeFallo>}
 */
const MOTIVO_SIN_RESPUESTA = new Map([
  [ERROR_DE_PLAZO, 'tarda'],
  [ERROR_SIN_LIMPIEZA, 'sinLimpieza'],
  [ERROR_MOTOR_QUE_NO_COINCIDE, 'motorQueNoCoincide'],
  [ERROR_INSTALACION_QUE_NO_COINCIDE, 'motorQueNoCoincide'],
  [ERROR_SIN_SERVICE_WORKER, 'sinServiceWorker'],
  [ERROR_SERVICE_WORKER_NO_DISPONIBLE, 'sinServiceWorker'],
]);

/**
 * @param {unknown} error
 * @returns {MotivoDeFallo}
 */
export function motivoDelFallo(error) {
  if (!(error instanceof ErrorFaro) || error.codigo === CANCELADA) {
    return 'otro';
  }
  const { explicacion } = error;
  if (error.codigo === 0) {
    return MOTIVO_SIN_RESPUESTA.get(esTraducible(explicacion) ? explicacion.clave : '') ?? 'otro';
  }
  return respuestaDeError(error.codigo, error.datos).motivo;
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
export function sePuedeReintentar(error) {
  return MOTIVOS_DE_FALLO[motivoDelFallo(error)].reintentable;
}

/** @param {unknown} error */
export function requierePrepararElMotor(error) {
  if (!(error instanceof ErrorFaro) || !esTraducible(error.explicacion)) {
    return false;
  }
  return error.explicacion.clave === ERROR_SIN_DATOS || error.explicacion.clave === ERROR_DE_ARRANQUE;
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
export function esMotorQueNoCoincide(error) {
  return motivoDelFallo(error) === 'motorQueNoCoincide';
}

/** @param {unknown} error */
export function esSinServiceWorker(error) {
  return (
    error instanceof ErrorFaro &&
    esTraducible(error.explicacion) &&
    error.explicacion.clave === ERROR_SIN_SERVICE_WORKER
  );
}

/** @param {unknown} error @returns {boolean} */
export function esServiceWorkerNoDisponible(error) {
  return (
    error instanceof ErrorFaro &&
    esTraducible(error.explicacion) &&
    error.explicacion.clave === ERROR_SERVICE_WORKER_NO_DISPONIBLE
  );
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
export function esInstalacionQueNoCoincide(error) {
  return (
    error instanceof ErrorFaro &&
    esTraducible(error.explicacion) &&
    error.explicacion.clave === ERROR_INSTALACION_QUE_NO_COINCIDE
  );
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
export function esParadaDeModeracion(error) {
  return respuestaDelFallo(error)?.motivo === 'contenido';
}

/**
 * @param {unknown} error
 * @returns {Aviso[]}
 */
export function avisosDeModeracion(error) {
  if (!(error instanceof ErrorFaro) || !esParadaDeModeracion(error)) {
    return [];
  }
  const { avisos } = error.datos;
  return Array.isArray(avisos) ? avisos.filter(esAviso) : [];
}
