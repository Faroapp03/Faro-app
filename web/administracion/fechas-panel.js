import {
  conArticulo,
  fechaCorta,
  fechaNumerica,
  horaEnFrase,
  horaEscrita,
  partesEnZona,
  ZONA_BARCELONA,
} from '../scripts/fechas.js';
import { idiomaActual, texto } from '../scripts/textos.js';

const DIA_MS = 86_400_000;
const DIA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** @typedef {import('../scripts/fechas.js').PartesFecha} PartesFecha */

/** @param {number|string|Date} entrada @returns {number} */
function instanteDe(entrada) {
  const instante = typeof entrada === 'string' ? Date.parse(entrada) : Number(entrada);
  return Number.isNaN(new Date(instante).getTime()) ? Number.NaN : instante;
}
/** @param {number} instante @returns {PartesFecha} */
function partesEnCataluna(instante) {
  return partesEnZona(instante, ZONA_BARCELONA);
}
/**
 * @param {Pick<PartesFecha,'anio'|'mes'|'dia'>} desde
 * @param {Pick<PartesFecha,'anio'|'mes'|'dia'>} hasta
 */
function diasDeCalendario(desde, hasta) {
  return Math.round(
    (Date.UTC(hasta.anio, hasta.mes - 1, hasta.dia) - Date.UTC(desde.anio, desde.mes - 1, desde.dia)) / DIA_MS,
  );
}
/**
 * @param {Pick<PartesFecha,'anio'|'mes'|'dia'>} partes
 */
function elDia(partes) {
  const idioma = idiomaActual() === 'ca' ? 'ca' : 'es';
  return conArticulo(fechaCorta(partes, idioma), partes.dia, idioma, 'el');
}
/**
 * @param {PartesFecha} partes
 */
function horaLegible(partes) {
  const clave = partes.hora === 1 ? 'panel.fecha.a-la' : 'panel.fecha.a-las';
  return texto(clave, { hora: horaEnFrase(partes) });
}
/** @param {number} dias @param {string} prefijo @param {Record<string,string|number>} valores */
function relativo(dias, prefijo, valores) {
  if (dias === 0) {
    return texto(`${prefijo}.hoy`, valores);
  }
  if (dias === -1) {
    return texto(`${prefijo}.ayer`, valores);
  }
  if (dias === 1) {
    return texto(`${prefijo}.manana`, valores);
  }
  return dias < 0
    ? texto(`${prefijo}.pasado`, { ...valores, dias: -dias })
    : texto(`${prefijo}.futuro`, { ...valores, dias });
}

/**
 * @param {number|string|Date} entrada
 * @param {number} [ahora]
 */
export function fechaPanel(entrada, ahora = Date.now()) {
  const instante = instanteDe(entrada);
  if (!Number.isFinite(instante) || !Number.isFinite(ahora)) {
    return texto('panel.fecha-no-representable');
  }
  const partes = partesEnCataluna(instante);
  const dias = diasDeCalendario(partesEnCataluna(ahora), partes);
  return relativo(dias, 'panel.fecha', { hora: horaLegible(partes), fecha: elDia(partes) });
}
/**
 * @param {string} dia
 */
function partesDelDia(dia) {
  const [, anio, mes, numero] = DIA_ISO.exec(dia) ?? [];
  if (!anio) {
    return null;
  }
  const partes = { anio: Number(anio), mes: Number(mes), dia: Number(numero) };
  const fecha = new Date(Date.UTC(partes.anio, partes.mes - 1, partes.dia));
  const existe = fecha.getUTCFullYear() === partes.anio && fecha.getUTCMonth() === partes.mes - 1;
  return existe && fecha.getUTCDate() === partes.dia ? partes : null;
}
/**
 * @param {string} dia
 */
export function diaUtc(dia) {
  const partes = partesDelDia(dia);
  return partes ? fechaNumerica(partes) : texto('panel.fecha-no-representable');
}
/**
 * @param {string} dia
 * @param {number} [ahora]
 */
export function diaPanel(dia, ahora = Date.now()) {
  const partes = partesDelDia(dia);
  if (!partes || !Number.isFinite(ahora)) {
    return texto('panel.fecha-no-representable');
  }
  const dias = diasDeCalendario(partesEnCataluna(ahora), partes);
  return relativo(dias, 'panel.dia', { fecha: elDia(partes) });
}
/**
 * @param {number|string|Date} entrada
 * @param {number} [ahora]
 */
export function fechaConUtc(entrada, ahora = Date.now()) {
  const instante = instanteDe(entrada);
  if (!Number.isFinite(instante)) {
    return texto('panel.fecha-no-representable');
  }
  const registro = typeof entrada === 'string' ? entrada : new Date(instante).toISOString();
  return `${fechaPanel(instante, ahora)} (${texto('panel.fecha.utc', { fecha: registro })})`;
}
/**
 * @param {string|number|null|undefined} valor
 * @param {string} [ausente]
 * @param {number} [ahora]
 */
export function fechaTecnica(valor, ausente = 'panel.sin-registro', ahora = Date.now()) {
  if (valor === null || valor === undefined) {
    return texto(ausente);
  }
  if (typeof valor === 'string' && DIA_ISO.test(valor)) {
    return `${diaPanel(valor, ahora)} (${texto('panel.fecha.registro-dia', { fecha: valor })})`;
  }
  return fechaConUtc(valor, ahora);
}
/**
 * @param {number|string|Date} entrada
 */
export function fechaAbsoluta(entrada) {
  const instante = instanteDe(entrada);
  if (!Number.isFinite(instante)) {
    return texto('panel.fecha-no-representable');
  }
  const partes = partesEnCataluna(instante);
  return `${fechaNumerica(partes)} ${horaEscrita(partes)}`;
}
