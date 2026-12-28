import { texto } from '../scripts/textos.js';
import { PREGUNTAS_ENCUESTA, TIPOS_ENCUESTA } from './cliente-encuesta.js';

/** @typedef {import('./cliente-encuesta.js').ResultadosEncuesta} ResultadosEncuesta */
/** @typedef {import('./cliente-encuesta.js').CodigoEncuesta} CodigoEncuesta */
/** @typedef {import('./cliente-encuesta.js').TipoEncuesta} TipoEncuesta */

export const CLAVE_PREGUNTA = Object.freeze({
  informe: 'encuesta.participante.informe',
  ocupacion: 'encuesta.participante.ocupacion',
  comprension: 'encuesta.participante.comprension',
  confianza: 'encuesta.participante.confianza',
  formacion: 'encuesta.participante.formacion',
  inscripcion: 'encuesta.participante.inscripcion',
  facilidad: 'encuesta.participante.facilidad',
  dificultad: 'encuesta.participante.dificultad',
  acompanamiento: 'encuesta.participante.acompanamiento',
  recomendacion: 'encuesta.participante.recomendacion',
  ayudaOrientacion: 'encuesta.profesional.ayuda-orientacion',
  explicarCambio: 'encuesta.profesional.explicar-cambio',
  encajeFormacion: 'encuesta.profesional.encaje-formacion',
  fiabilidad: 'encuesta.profesional.fiabilidad',
  mejora: 'encuesta.profesional.mejora',
});

/** @param {string} pregunta */
export function textoPregunta(pregunta) {
  const clave = /** @type {Record<string,string>} */ (CLAVE_PREGUNTA)[pregunta];
  return clave ? texto(clave) : pregunta;
}
/**
 * @param {string} pregunta
 * @param {string} valor
 */
export function textoValor(pregunta, valor) {
  if (/^[1-5]$/u.test(valor)) {
    return `${valor}, ${texto(`encuesta.escala.${valor}`)}`;
  }
  return texto(`${textoDeClave(pregunta)}.${valor.replaceAll('_', '-')}`);
}
/** @param {string} pregunta */
function textoDeClave(pregunta) {
  return /** @type {Record<string,string>} */ (CLAVE_PREGUNTA)[pregunta] ?? pregunta;
}

const DECIMAS = 10;
const POR_CIEN = 100;
/** @param {number} n @param {number} total */
export function porcentaje(n, total) {
  return total > 0 ? Math.round((n * POR_CIEN * DECIMAS) / total) / DECIMAS : null;
}
/**
 * @param {import('./cliente-encuesta.js').EscalaPregunta} escala
 */
export function media(escala) {
  return escala.respuestas > 0 ? Math.round((escala.suma * DECIMAS) / escala.respuestas) / DECIMAS : null;
}
/** @param {number} cifra */
export function conUnDecimal(cifra) {
  return cifra.toFixed(1).replace('.', ',');
}
/**
 * @param {string} pregunta
 * @param {string} valor
 * @param {import('./cliente-encuesta.js').RecuentoPregunta} dato
 */
export function lineaDeValor(pregunta, valor, dato) {
  const n = dato.valores[valor] ?? 0;
  const parte = porcentaje(n, dato.denominador);
  const datos = { valor: textoValor(pregunta, valor), n, total: dato.denominador };
  return parte === null
    ? texto('panel.piloto.recuento-sin-base', datos)
    : texto('panel.piloto.recuento', { ...datos, porcentaje: conUnDecimal(parte) });
}
/**
 * @param {TipoEncuesta} tipo
 * @param {import('./cliente-encuesta.js').RecuentoPregunta} dato
 * @returns {string[]}
 */
export function lineasDeIndicadores(tipo, dato) {
  const t = (/** @type {string} */ clave, /** @type {Record<string,string|number>} */ valores) =>
    texto(`panel.piloto.${clave}`, valores);
  const lineas = [];
  const promedio = dato.escala ? media(dato.escala) : null;
  if (tipo === 'profesional' && dato.escala) {
    lineas.push(
      promedio === null
        ? t('media-sin-respuestas', {})
        : t('media', { media: conUnDecimal(promedio), n: dato.escala.respuestas }),
    );
  }
  const meta = dato.meta;
  if (meta?.criterio === 'media') {
    lineas.push(t('meta.media', { objetivo: meta.objetivo }));
  }
  if (meta?.criterio === 'proporcion') {
    const parte = porcentaje(meta.favorables, meta.base);
    const valores = { objetivo: meta.objetivo, favorables: meta.favorables, base: meta.base };
    lineas.push(
      parte === null
        ? t('meta.proporcion-sin-base', valores)
        : t('meta.proporcion', { ...valores, porcentaje: conUnDecimal(parte) }),
    );
    if (meta.fueraDeLaBase > 0) {
      lineas.push(t('meta.fuera', { n: meta.fueraDeLaBase, total: dato.denominador }));
    }
  }
  return lineas;
}
/**
 * @param {readonly CodigoEncuesta[]} codigos
 * @param {string} origen
 */
export function enlacesCompletos(codigos, origen) {
  return codigos.map((c) => `${origen}${c.enlaceRelativo}`).join('\n');
}
/**
 * @param {string} nombre
 * @param {string} prefijo
 * @param {'txt'|'csv'} [extension]
 */
export function nombreDeArchivo(nombre, prefijo, extension = 'txt') {
  const limpio = nombre
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  return `${prefijo}-${limpio || 'entidad'}.${extension}`;
}
/**
 * @param {{nombre:string,tipo:TipoEncuesta,cantidad:number,compartido?:boolean}} lote
 * @param {boolean} conPortal
 */
export function textoDelCorreo(lote, conPortal = true) {
  const modo = lote.compartido ? '-compartido' : '';
  return [
    texto('panel.piloto.correo.saludo', { nombre: lote.nombre }),
    texto(`panel.piloto.correo.${lote.tipo}${modo}`, { cantidad: lote.cantidad }),
    texto(`panel.piloto.correo.anonimo${modo}`),
    ...(conPortal ? [texto('panel.piloto.correo.contrasena')] : []),
    texto(`panel.piloto.correo.enlaces${modo}`),
    texto('panel.piloto.correo.despedida'),
  ].join('\n\n');
}

const SEPARADOR = ';';
export const PLAZO_DESCARGA_MS = 300_000;
/**
 * @param {string|number} valor
 */
function campo(valor) {
  let celda = String(valor);
  if (typeof valor === 'string' && /^[=+\-@\t\r]/u.test(celda)) {
    celda = `'${celda}`;
  }
  return /[";\n\r]/u.test(celda) ? `"${celda.replaceAll('"', '""')}"` : celda;
}
/** @param {readonly (string|number)[]} valores */
export function lineaCsv(valores) {
  return valores.map(campo).join(SEPARADOR);
}
/** @param {number} n @param {number} total */
function campoPorcentaje(n, total) {
  const parte = porcentaje(n, total);
  return parte === null ? '' : conUnDecimal(parte);
}
/**
 * @param {TipoEncuesta} tipo
 * @param {string} pregunta
 * @param {import('./cliente-encuesta.js').RecuentoPregunta} dato
 */
function filasDeIndicadores(tipo, pregunta, dato) {
  const t = (/** @type {string} */ clave, /** @type {Record<string,string|number>} */ valores = {}) =>
    `${textoPregunta(pregunta)} · ${texto(`panel.piloto.csv.${clave}`, valores)}`;
  const inicio = ['indicador', tipo, pregunta];
  /** @type {(string|number)[][]} */
  const filas = [];
  const promedio = dato.escala ? media(dato.escala) : null;
  if (tipo === 'profesional' && dato.escala) {
    const cifra = promedio === null ? '' : conUnDecimal(promedio);
    filas.push([...inicio, 'media', t('media'), dato.escala.suma, dato.escala.respuestas, '', cifra]);
  }
  const meta = dato.meta;
  if (meta?.criterio === 'media') {
    filas.push([...inicio, 'meta_media', t('meta-media', { objetivo: meta.objetivo }), '', '', '', meta.objetivo]);
  }
  if (meta?.criterio === 'proporcion') {
    const porcentajeMeta = campoPorcentaje(meta.favorables, meta.base);
    const frase = t('meta-proporcion', { objetivo: meta.objetivo });
    filas.push([...inicio, 'meta_favorables', frase, meta.favorables, meta.base, porcentajeMeta, '']);
    filas.push([...inicio, 'fuera_de_la_base', t('fuera'), meta.fueraDeLaBase, dato.denominador, '', '']);
  }
  return filas;
}
/**
 * @param {TipoEncuesta} tipo
 * @param {import('./cliente-encuesta.js').RecuentoTipo} recuento
 */
function filasDeTipo(tipo, recuento) {
  /** @type {(string|number)[][]} */
  const filas = [
    ['respuestas', tipo, 'respuestas', '', texto('panel.piloto.csv.respuestas'), recuento.respuestas, '', '', ''],
  ];
  if (
    recuento.respuestas > 0 &&
    Object.keys(recuento.preguntas).length < Object.keys(PREGUNTAS_ENCUESTA[tipo]).length
  ) {
    filas.push(['privacidad', tipo, '', '', texto('panel.piloto.csv.reserva'), '', '', '', '']);
  }
  for (const [pregunta, valores] of Object.entries(PREGUNTAS_ENCUESTA[tipo])) {
    const dato = recuento.preguntas[pregunta];
    if (!dato) {
      continue;
    }
    for (const valor of valores) {
      const n = dato.valores[valor] ?? 0;
      const textoOpcion = `${textoPregunta(pregunta)} · ${textoValor(pregunta, valor)}`;
      filas.push([
        'respuestas',
        tipo,
        pregunta,
        valor,
        textoOpcion,
        n,
        dato.denominador,
        campoPorcentaje(n, dato.denominador),
        '',
      ]);
    }
    filas.push(...filasDeIndicadores(tipo, pregunta, dato));
  }
  return filas;
}
/**
 * @param {ResultadosEncuesta} resultados
 */
export function csvDeResultados(resultados) {
  if (resultados.abierta || !resultados.recuentos) {
    throw new Error('ronda_abierta');
  }
  /** @type {(string|number)[][]} */
  const filas = [
    ['apartado', 'tipo', 'pregunta', 'valor', 'texto', 'recuento', 'denominador', 'porcentaje', 'media'],
    ['cuestionario', '', '', resultados.cuestionario, texto('panel.piloto.csv.cuestionario'), '', '', '', ''],
  ];
  for (const tipo of TIPOS_ENCUESTA) {
    const recuento = resultados.recuentos?.[tipo];
    if (recuento && (recuento.respuestas > 0 || Object.keys(recuento.preguntas).length)) {
      filas.push(...filasDeTipo(tipo, recuento));
    }
  }
  return `﻿${filas.map(lineaCsv).join('\r\n')}\r\n`;
}
/**
 * @param {string} contenido
 * @param {string} nombre
 * @param {string} tipo
 */
export function descargar(contenido, nombre, tipo) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const enlace = document.createElement('a');
  enlace.setAttribute('href', url);
  enlace.setAttribute('download', nombre);
  enlace.hidden = true;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  let retirada = false;
  /** @type {number} */
  let plazo = 0;
  const retirar = () => {
    if (retirada) {
      return;
    }
    retirada = true;
    window.clearTimeout(plazo);
    window.removeEventListener('pagehide', retirar);
    URL.revokeObjectURL(url);
  };
  plazo = window.setTimeout(retirar, PLAZO_DESCARGA_MS);
  window.addEventListener('pagehide', retirar);
  return retirar;
}
