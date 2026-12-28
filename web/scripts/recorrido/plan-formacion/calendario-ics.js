import { TEXTOS_FORMACION as CA } from '../../../idiomas/ca/formacion.js';
import { TEXTOS_FORMACION as ES } from '../../../idiomas/es/formacion.js';
import { crear } from '../../dom.js';
import { fechaIso, partesEnZona, ZONA_BARCELONA } from '../../fechas.js';
import { horaConZonaValida } from './datos-documento.js';
import { duracionDeEstudio } from './duracion-de-estudio.js';

/** @import { PlanElegido } from './contrato.js' */
/** @typedef {{fecha:string, minutos:number, indice:number}} Reserva */
/** @typedef {{indice:number, inicio:string|null, fin:string|null}} Sesion */
/** @typedef {{semanas:{slots:Reserva[]}[], sesiones:Sesion[]}} Cronograma */
const ZONA = ZONA_BARCELONA;
const OCTETOS_POR_LINEA = 75;
const DIA_MS = 86_400_000;
const MARGEN_DE_DESCARGA_MS = 60_000;
const ZONA_MADRID = [
  'BEGIN:VTIMEZONE',
  `TZID:${ZONA}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];
/** @param {string} texto */
function escapar(texto) {
  return texto.replace(/[\\;,]/gu, (c) => `\\${c}`).replace(/\r\n|\r|\n/gu, '\\n');
}
/**
 * @param {string} linea
 */
function plegar(linea) {
  const codificador = new TextEncoder();
  const partes = [];
  let actual = '';
  let octetos = 0;
  for (const caracter of linea) {
    const tamano = codificador.encode(caracter).length;
    const limite = partes.length === 0 ? OCTETOS_POR_LINEA : OCTETOS_POR_LINEA - 1;
    if (octetos + tamano > limite) {
      partes.push(actual);
      actual = '';
      octetos = 0;
    }
    actual += caracter;
    octetos += tamano;
  }
  partes.push(actual);
  return partes.join('\r\n ');
}
/** @param {string} instante */
function utc(instante) {
  return new Date(instante)
    .toISOString()
    .replace(/[-:]/gu, '')
    .replace(/\.\d{3}/u, '');
}
/** @param {string} instante */
function horaEnMadrid(instante) {
  const partes = partesEnZona(instante, ZONA);
  const [hora, minuto, segundo] = [partes.hora, partes.minuto, partes.segundo].map((n) => String(n).padStart(2, '0'));
  return `${fechaIso(partes).replace(/-/gu, '')}T${hora}${minuto}${segundo}`;
}
/** @param {string} dia */
function diaCompleto(dia) {
  const siguiente = new Date(Date.parse(`${dia}T12:00:00Z`) + DIA_MS).toISOString().slice(0, 10);
  return [`DTSTART;VALUE=DATE:${dia.replace(/-/gu, '')}`, `DTEND;VALUE=DATE:${siguiente.replace(/-/gu, '')}`];
}
/**
 * @param {{inicio:string|null,fin:string|null}} sesion
 * @param {number} desde
 */
function sesionExportable(sesion, desde) {
  if (!sesion.inicio || !horaConZonaValida(sesion.inicio) || Date.parse(sesion.inicio) < desde) {
    return false;
  }
  return !sesion.fin || !horaConZonaValida(sesion.fin) || Date.parse(sesion.fin) > Date.parse(sesion.inicio);
}
/**
 * @param {PlanElegido} plan
 * @param {Cronograma} cronograma
 * @returns {string[][]}
 */
function eventosDelPlan(plan, cronograma) {
  const d = plan.idioma === 'ca' ? CA : ES;
  const sello = utc(plan.confirmadoEl);
  /** @type {string[][]} */
  const eventos = [];
  /** @param {number} indice @param {string[]} cuerpo @param {{resumen:string,nota:string,ocupa:boolean}} tipo */
  const evento = (indice, cuerpo, { resumen, nota, ocupa }) => {
    const opcion = plan.elecciones[indice];
    if (!opcion) {
      throw new TypeError('Curso del calendario no válido');
    }
    eventos.push([
      'BEGIN:VEVENT',
      `UID:faro-${sello}-${eventos.length + 1}@faroapp.org`,
      `DTSTAMP:${sello}`,
      ...cuerpo,
      `SUMMARY:${escapar(`${resumen} · ${opcion.oferta.titulo_programa}`)}`,
      `URL:${new URL(opcion.oferta.url).href}`,
      `DESCRIPTION:${escapar(`${nota}\n${d['formacion.calendario.ficha']}: ${opcion.oferta.url}`)}`,
      `TRANSP:${ocupa ? 'OPAQUE' : 'TRANSPARENT'}`,
      'END:VEVENT',
    ]);
  };
  for (const reserva of cronograma.semanas.flatMap((semana) => semana.slots)) {
    const resumen = `${d['formacion.calendario.estudio']} (${duracionDeEstudio(reserva.minutos)})`;
    evento(reserva.indice, diaCompleto(reserva.fecha), { resumen, nota: d['formacion.calendario.nota'], ocupa: false });
  }
  const desde = Date.parse(plan.confirmadoEl);
  const sesion = {
    resumen: d['formacion.calendario.sesion'],
    nota: d['formacion.calendario.nota-sesion'],
    ocupa: true,
  };
  for (const publicada of cronograma.sesiones.filter((s) => sesionExportable(s, desde))) {
    const fin =
      publicada.fin && horaConZonaValida(publicada.fin) ? [`DTEND;TZID=${ZONA}:${horaEnMadrid(publicada.fin)}`] : [];
    evento(publicada.indice, [`DTSTART;TZID=${ZONA}:${horaEnMadrid(publicada.inicio ?? '')}`, ...fin], sesion);
  }
  return eventos;
}
/** @param {PlanElegido} plan @param {Cronograma} cronograma @returns {string} */
export function calendarioDelPlan(plan, cronograma) {
  const eventos = eventosDelPlan(plan, cronograma);
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Faro//Plan de formacion//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...ZONA_MADRID,
    ...eventos.flat(),
    'END:VCALENDAR',
  ];
  return `${lineas.map(plegar).join('\r\n')}\r\n`;
}
/**
 * @param {PlanElegido} plan
 * @param {Cronograma} cronograma
 */
export function botonDelCalendario(plan, cronograma) {
  if (!cronograma.sesiones.some((sesion) => sesionExportable(sesion, Date.parse(plan.confirmadoEl)))) {
    return [];
  }
  const etiqueta = plan.idioma === 'ca' ? 'Descarrega les dates de classe (.ics)' : 'Descargar fechas de clase (.ics)';
  const boton = crear('button', {
    type: 'button',
    className: 'rc-boton-secundario pe-calendario-ics',
    textContent: etiqueta,
  });
  boton.addEventListener('click', () => {
    const archivo = new Blob([calendarioDelPlan(plan, cronograma)], { type: 'text/calendar;charset=utf-8' });
    const direccion = URL.createObjectURL(archivo);
    const enlace = crear('a', { href: direccion, download: 'faro-plan-de-formacion.ics' });
    enlace.click();
    let liberado = false;
    const liberar = () => {
      if (!liberado) {
        liberado = true;
        URL.revokeObjectURL(direccion);
      }
    };
    setTimeout(liberar, MARGEN_DE_DESCARGA_MS);
    window.addEventListener('pagehide', liberar, { once: true });
  });
  return [crear('div', { className: 'pe-calendario-exportar' }, boton)];
}
