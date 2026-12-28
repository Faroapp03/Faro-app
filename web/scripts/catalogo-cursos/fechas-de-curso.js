import {
  conArticulo,
  diaYMesEnFrase,
  fechaLarga,
  fechaLargaConHora,
  horaEnFrase,
  partesDelDia,
  partesEnZona,
} from '../fechas.js';

/** @import { IdiomaFecha, PartesFecha } from '../fechas.js' */
/** @typedef {Readonly<{partes: PartesFecha, conHora: boolean, husoConocido: boolean}>} FechaLeida */

const FECHA_PUBLICADA = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})?)?$/u;
const HUSO_DESCONOCIDO = '-00:00';
const HUSO_POR_CONFIRMAR = Object.freeze({ es: 'huso horario por confirmar', ca: 'fus horari per confirmar' });
const LA_UNA = 1;
const ULTIMA_HORA = 23;
const ULTIMO_MINUTO = 59;
const LAS_ONCE = 11;
const HORAS_CON_APOSTROFO = Object.freeze([LA_UNA, LAS_ONCE]);

/**
 * @param {PartesFecha} p
 */
function delimitaElDia(p) {
  return (p.hora === 0 && p.minuto === 0) || (p.hora === ULTIMA_HORA && p.minuto === ULTIMO_MINUTO);
}

/** @param {string} valor @returns {FechaLeida} */
export function leerFechaPublicada(valor) {
  const leida = FECHA_PUBLICADA.exec(valor);
  const dia = leida?.[1];
  if (!leida || !dia) {
    throw new TypeError('La fecha publicada no es válida');
  }
  const [, , hora, minuto, segundo = '00', huso] = leida;
  if (hora === undefined || minuto === undefined) {
    return Object.freeze({ partes: partesDelDia(dia), conHora: false, husoConocido: true });
  }
  const husoConocido = Boolean(huso) && huso !== HUSO_DESCONOCIDO;
  const partes = husoConocido
    ? partesEnZona(`${dia}T${hora}:${minuto}:${segundo}${huso}`)
    : Object.freeze({ ...partesDelDia(dia), hora: Number(hora), minuto: Number(minuto), segundo: Number(segundo) });
  return Object.freeze({ partes, conHora: !delimitaElDia(partes), husoConocido });
}

/**
 * @param {string} texto
 * @param {readonly FechaLeida[]} fechas
 * @param {IdiomaFecha} idioma
 */
function conAvisoDeHuso(texto, fechas, idioma) {
  return fechas.some((f) => f.conHora && !f.husoConocido) ? `${texto} (${HUSO_POR_CONFIRMAR[idioma]})` : texto;
}

/** @param {FechaLeida} fecha @param {IdiomaFecha} idioma */
function escrita(fecha, idioma) {
  return fecha.conHora ? fechaLargaConHora(fecha.partes, idioma) : fechaLarga(fecha.partes, idioma);
}

/**
 * @param {string} valor
 * @param {IdiomaFecha} idioma
 */
export function fechaDeCurso(valor, idioma) {
  const fecha = leerFechaPublicada(valor);
  return conAvisoDeHuso(escrita(fecha, idioma), [fecha], idioma);
}

/** @param {string} valor @param {IdiomaFecha} idioma */
export function diaDeCurso(valor, idioma) {
  return fechaLarga(leerFechaPublicada(valor).partes, idioma);
}

/** @typedef {'el'|'al'|'hasta'|'desde'|'de'} FormaEnFrase */

/**
 * @param {string} valor
 * @param {IdiomaFecha} idioma
 * @param {FormaEnFrase} forma
 */
export function fechaDeCursoEnFrase(valor, idioma, forma) {
  return conArticulo(fechaDeCurso(valor, idioma), leerFechaPublicada(valor).partes.dia, idioma, forma);
}

/**
 * @param {string} valor
 * @param {IdiomaFecha} idioma
 * @param {FormaEnFrase} forma
 */
export function diaDeCursoEnFrase(valor, idioma, forma) {
  return conArticulo(diaDeCurso(valor, idioma), leerFechaPublicada(valor).partes.dia, idioma, forma);
}

/** @param {PartesFecha} a @param {PartesFecha} b */
function mismoDia(a, b) {
  return a.anio === b.anio && a.mes === b.mes && a.dia === b.dia;
}

/**
 * @param {PartesFecha} desde
 * @param {PartesFecha} hasta
 * @param {IdiomaFecha} idioma
 */
function deHoraAHora(desde, hasta, idioma) {
  const de = idioma === 'ca' && HORAS_CON_APOSTROFO.includes(desde.hora) ? 'd’' : 'de ';
  return `${de}${horaEnFrase(desde)} a ${horaEnFrase(hasta)}`;
}

/**
 * @param {PartesFecha} p
 * @param {IdiomaFecha} idioma
 */
function hastaLaHora(p, idioma) {
  const articulo = p.hora === LA_UNA ? 'la' : { es: 'las', ca: 'les' }[idioma];
  return `${idioma === 'ca' ? 'fins a' : 'hasta'} ${articulo} ${horaEnFrase(p)}`;
}

/**
 * @param {FechaLeida} desde
 * @param {FechaLeida} hasta
 * @param {IdiomaFecha} idioma
 */
function periodoDeUnDia(desde, hasta, idioma) {
  const dia = fechaLarga(desde.partes, idioma);
  const misma = horaEnFrase(desde.partes) === horaEnFrase(hasta.partes);
  if (desde.conHora && hasta.conHora && !misma) {
    return `${dia}, ${deHoraAHora(desde.partes, hasta.partes, idioma)}`;
  }
  if (!desde.conHora && hasta.conHora) {
    return `${dia}, ${hastaLaHora(hasta.partes, idioma)}`;
  }
  return escrita(desde, idioma);
}

/**
 * @param {PartesFecha} desde
 * @param {PartesFecha} hasta
 * @param {IdiomaFecha} idioma
 */
function intervaloDeDias(desde, hasta, idioma) {
  let primero = String(desde.dia);
  if (desde.anio !== hasta.anio) {
    primero = fechaLarga(desde, idioma);
  } else if (desde.mes !== hasta.mes) {
    primero = diaYMesEnFrase(desde, idioma);
  }
  return `${conArticulo(primero, desde.dia, idioma, 'de')} ${conArticulo(fechaLarga(hasta, idioma), hasta.dia, idioma, 'al')}`;
}

/**
 * @param {string} inicio
 * @param {string} fin
 * @param {IdiomaFecha} idioma
 */
export function periodoDeCurso(inicio, fin, idioma) {
  const desde = leerFechaPublicada(inicio);
  const hasta = leerFechaPublicada(fin);
  return conAvisoDeHuso(periodoEscrito(desde, hasta, idioma), [desde, hasta], idioma);
}

/** @param {FechaLeida} desde @param {FechaLeida} hasta @param {IdiomaFecha} idioma */
function periodoEscrito(desde, hasta, idioma) {
  if (mismoDia(desde.partes, hasta.partes)) {
    return periodoDeUnDia(desde, hasta, idioma);
  }
  if (desde.conHora || hasta.conHora) {
    const de = conArticulo(escrita(desde, idioma), desde.partes.dia, idioma, 'de');
    return `${de} ${conArticulo(escrita(hasta, idioma), hasta.partes.dia, idioma, 'al')}`;
  }
  return intervaloDeDias(desde.partes, hasta.partes, idioma);
}

/**
 * @param {string} texto
 */
export function conMayuscula(texto) {
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;
}
