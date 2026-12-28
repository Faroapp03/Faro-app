import { MAX_RELATO } from '../protocolo-web.js';

/** @typedef {{ pregunta: string, opcion: string }} Respuesta */
/**
 * @typedef {{
 *   texto: string,
 *   respuestas: readonly Respuesta[],
 *   aclaraciones: number,
 *   anadido: string,
 *   sinAvance: number,
 * }} Estado
 */

export const MAX_LETRAS = MAX_RELATO;
/** @returns {Estado} */
export function estadoInicial() {
  return {
    texto: '',
    respuestas: [],
    aclaraciones: 0,
    anadido: '',
    sinAvance: 0,
  };
}

/**
 * @param {Estado} estado
 * @param {string} texto
 * @returns {Estado}
 */
export function empezar(estado, texto) {
  return {
    ...estado,
    texto: texto.trim().slice(0, MAX_LETRAS),
    respuestas: [],
    aclaraciones: 0,
    anadido: '',
  };
}

/**
 * @param {Estado} estado
 * @param {string} nuevo
 * @returns {Estado}
 */
export function anadirTexto(estado, nuevo) {
  const limpio = nuevo.trim();
  if (esRepeticion(estado.texto, limpio)) {
    return { ...estado };
  }
  return {
    ...estado,
    texto: `${estado.texto}. ${limpio}`.slice(0, MAX_LETRAS),
    anadido: (estado.anadido ? `${estado.anadido}. ${limpio}` : limpio).slice(0, MAX_LETRAS),
  };
}

/**
 * @param {Estado} estado
 * @returns {Estado}
 */
export function trasCortesia(estado) {
  return {
    ...estado,
    texto: '',
    respuestas: [],
    aclaraciones: 0,
    anadido: '',
    sinAvance: estado.sinAvance + 1,
  };
}

/** @param {string} texto */
function palabras(texto) {
  return (
    texto
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/**
 * @param {string} texto
 * @param {string} nuevo
 */
function esRepeticion(texto, nuevo) {
  const ya = new Set(palabras(texto));
  const nuevas = palabras(nuevo);
  return nuevas.length > 0 && nuevas.every((p) => ya.has(p));
}

const MAX_ACLARACIONES = 1;

/**
 * @param {Estado} estado
 * @param {string} nuevo
 * @returns {Estado}
 */
export function aclarar(estado, nuevo) {
  const texto = esRepeticion(estado.texto, nuevo)
    ? estado.texto
    : `${estado.texto}. ${nuevo.trim()}`.slice(0, MAX_LETRAS);
  return {
    ...estado,
    texto,
    respuestas: [],
    aclaraciones: estado.aclaraciones + 1,
  };
}

/** @param {Estado} estado */
function sinMasAclaraciones(estado) {
  return estado.aclaraciones >= MAX_ACLARACIONES;
}

/**
 * @typedef {{ tipo: 'pregunta', pregunta: { id: string, tipo?: string, texto: string, opciones: readonly { id: string }[] } }
 *   | { tipo: 'propuesta', mejor: { grupo: string, ocupacion?: { esco: string } },
 *       alternativas: readonly { id: string }[] }
 *   | { tipo: 'decidida' | 'no_encontrada' }} PasoVisto
 */
/**
 * @param {{ paso: PasoVisto } | null} u
 */
export function huellaDelPaso(u) {
  if (!u) {
    return '';
  }
  const { paso } = u;
  if (paso.tipo === 'pregunta') {
    const { id, tipo, texto, opciones } = paso.pregunta;
    return JSON.stringify(['pregunta', id, tipo, texto, opciones.map((o) => o.id)]);
  }
  if (paso.tipo === 'propuesta') {
    return JSON.stringify([
      'propuesta',
      paso.mejor.grupo,
      paso.mejor.ocupacion?.esco,
      ...paso.alternativas.map((a) => a.id),
    ]);
  }
  return paso.tipo;
}

const TOPE_SIN_AVANCE = 2;

/**
 * @typedef {'cortesia' | 'aclarar' | 'guiado' | 'pregunta' | 'confirmar' | 'decidida' | 'familias'} Destino
 */
/**
 * @typedef {{ cortesia?: readonly string[], sinComprension: boolean }} LecturaDelPaso
 * @typedef {{ tipo: string }} PasoDelMotor
 */

/**
 * @param {Estado} estado
 * @param {{ lectura: LecturaDelPaso, paso: PasoDelMotor }} respuesta
 * @param {{ sinCambios?: boolean }} [opciones]
 * @returns {{ estado: Estado, destino: Destino, aviso?: string }}
 */
export function destinoDelPaso(estado, { lectura, paso }, { sinCambios = false } = {}) {
  const sinRespuestas = estado.respuestas.length === 0;
  if (lectura.cortesia?.length && sinRespuestas) {
    const tras = trasCortesia(estado);
    return tras.sinAvance >= TOPE_SIN_AVANCE
      ? { estado: tras, destino: 'guiado', aviso: 'recorrido.local.guiado.cortesia' }
      : { estado: tras, destino: 'cortesia' };
  }
  if (lectura.sinComprension && sinRespuestas) {
    const fallido = { ...estado, sinAvance: estado.sinAvance + 1 };
    return sinMasAclaraciones(estado) || fallido.sinAvance >= TOPE_SIN_AVANCE
      ? { estado: fallido, destino: 'familias', aviso: 'recorrido.local.familias.sin-entender' }
      : { estado: fallido, destino: 'aclarar' };
  }
  if (sinCambios) {
    const fallido = { ...estado, sinAvance: estado.sinAvance + 1 };
    return { estado: fallido, destino: 'guiado', aviso: 'recorrido.local.guiado.sin-cambios' };
  }
  const avanza = { ...estado, sinAvance: 0 };
  switch (paso.tipo) {
    case 'pregunta':
      return { estado: avanza, destino: 'pregunta' };
    case 'propuesta':
      return { estado: avanza, destino: 'confirmar' };
    case 'decidida':
      return { estado: avanza, destino: 'decidida' };
    default:
      return { estado: avanza, destino: 'familias', aviso: 'recorrido.local.familias.tras-rechazos' };
  }
}

/**
 * @param {Estado} estado
 * @param {string} pregunta
 * @param {string} opcion
 * @returns {Estado}
 */
export function responder(estado, pregunta, opcion) {
  const sinEsa = estado.respuestas.filter((r) => r.pregunta !== pregunta);
  return { ...estado, respuestas: [...sinEsa, { pregunta, opcion }] };
}

/**
 * @param {Estado} estado
 * @returns {Estado}
 */
export function deshacer(estado) {
  return { ...estado, respuestas: estado.respuestas.slice(0, -1) };
}
