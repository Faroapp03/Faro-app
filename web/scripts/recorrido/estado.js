import { MOTIVOS_DE_FALLO } from './api/errores.js';
import { comparable } from './formato.js';

/** @import { Idioma } from '../textos.js' */
/** @import { MotivoDeFallo } from './api/errores.js' */
/** @import { Eleccion } from './flujo-ocupacion.js' */
/** @import { FichaDeGrupo, TareaOficial } from './traduccion-api.js' */
/** @import { PreferenciasSeleccion, SeleccionFormacion } from '../../../src/seleccion-formacion/contrato.ts' */
/** @import { PlanElegido } from './plan-formacion/contrato.js' */
/**
 * @typedef {{ seleccion: SeleccionFormacion, plan: PlanElegido, preferencias: PreferenciasSeleccion, objetivo: string,
 *   idioma: Idioma, fecha: string }} HojaConfirmada
 */
/** @import { TareaEntrada, Tiempo } from '../../../src/dominio/tipos-entrada.ts' */

export const MIN_LETRAS_TAREA = 3;

/**
 * @typedef {Eleccion & { palabra: string, titulo: string }} Ocupacion
 */
/**
 * @typedef {NonNullable<TareaEntrada['estimacion']>} Estimacion
 */
/**
 * @typedef {Object} Tarea
 * @property {number} id
 * @property {boolean} marcada
 * @property {string} texto
 * @property {Tiempo | null} tiempo
 * @property {string | null} oficial
 * @property {string | null} propuesta
 * @property {string | null} emparejadaPara
 * @property {Estimacion | null} estimacion
 * @property {string | null} estimadaPara
 * @property {{ para: string, motivo: MotivoDeFallo } | null} [sinEstimacion]
 */
/**
 * @typedef {TareaOficial & { grupo: string }} TareaOficialDelGrupo
 */
/**
 * @typedef {Object} EstadoDelRecorrido
 * @property {Ocupacion | null} ocupacion
 * @property {{ principal: FichaDeGrupo | null, secundario: FichaDeGrupo | null }} grupos
 * @property {Tarea[]} tareas
 * @property {number} siguienteId
 * @property {string | null} textoSinLeer
 * @property {HojaConfirmada | null} hojaDeRuta
 */

/** @returns {EstadoDelRecorrido} */
function nuevoEstado() {
  return {
    ocupacion: null,
    grupos: { principal: null, secundario: null },
    tareas: [],
    siguienteId: 1,
    textoSinLeer: null,
    hojaDeRuta: null,
  };
}

/**
 * @type {EstadoDelRecorrido}
 */
export const estado = nuevoEstado();

/**
 * @returns {void}
 */
export function reiniciarEstado() {
  Object.assign(estado, nuevoEstado());
}

/**
 * @param {{ haHablado: boolean, escrito: string }} pagina
 * @returns {boolean}
 */
export function hayAlgoQuePerder({ haHablado, escrito }) {
  return haHablado || escrito.trim() !== '' || estado.ocupacion !== null || estado.tareas.length > 0;
}

/**
 * @param {string} texto
 * @param {string | null} [oficial]
 * @returns {Tarea}
 */
export function nuevaTarea(texto, oficial = null) {
  const id = estado.siguienteId++;
  return {
    id,
    marcada: false,
    texto,
    tiempo: null,
    oficial,
    propuesta: oficial,
    emparejadaPara: oficial ? texto : null,
    estimacion: null,
    estimadaPara: null,
  };
}

/**
 * @param {Tarea} tarea
 * @returns {boolean}
 */
export function emparejamientoCaducado(tarea) {
  return Boolean(tarea.oficial) && comparable(tarea.texto) !== comparable(tarea.emparejadaPara);
}

/**
 * @param {Tarea} tarea
 * @returns {void}
 */
export function olvidarEstimacion(tarea) {
  tarea.estimacion = null;
  tarea.estimadaPara = null;
  tarea.sinEstimacion = null;
}

/**
 * @param {Tarea} tarea
 * @param {string} texto
 * @param {MotivoDeFallo} motivo
 * @returns {void}
 */
export function anotarFallo(tarea, texto, motivo) {
  tarea.estimacion = null;
  tarea.estimadaPara = MOTIVOS_DE_FALLO[motivo].delTexto ? texto : null;
  tarea.sinEstimacion = { para: texto, motivo };
}

/**
 * @param {Tarea} tarea
 * @returns {void}
 */
export function anularEmparejamiento(tarea) {
  tarea.oficial = null;
  tarea.propuesta = null;
  tarea.emparejadaPara = null;
}

/**
 * @returns {Ocupacion}
 */
export function ocupacionElegida() {
  if (!estado.ocupacion) {
    throw new Error('El recorrido no tiene ocupación elegida');
  }
  return estado.ocupacion;
}

/**
 * @param {string} id
 * @param {Tarea} [salvo]
 * @returns {Tarea | undefined}
 */
export function quienCuenta(id, salvo) {
  return estado.tareas.find((tarea) => tarea !== salvo && tarea.oficial === id);
}

/**
 * @returns {FichaDeGrupo[]}
 */
function fichasDeLosGrupos() {
  return [estado.grupos.principal, estado.grupos.secundario].filter((ficha) => ficha !== null);
}

/**
 * @param {FichaDeGrupo | null} ficha
 * @returns {TareaOficialDelGrupo[]}
 */
export function oficialesDe(ficha) {
  return ficha ? ficha.tareas.map((tarea) => ({ ...tarea, grupo: ficha.titulo })) : [];
}

/**
 * @returns {TareaOficialDelGrupo[]}
 */
export function oficialesDeLosGrupos() {
  return fichasDeLosGrupos().flatMap(oficialesDe);
}
