import { crear } from '../../dom.js';
import { fechaCompleta, fechaIso, partesEnZona, partesUtc, ZONA_BARCELONA } from '../../fechas.js';
import { escribir } from '../../idioma.js';
import { conVersiones } from '../../textos.js';
import { inicioNoAnterior } from '../plan-formacion/disponibilidad-agenda.js';
import { crearCalendario } from './calendario-selector.js';
import { t, tarjetaPreferencia } from './controles-preferencias.js';
import { fechaUTC } from './fechas-selector.js';

/** @typedef {{dias:number[], minutosPorDia:number, inicio:string, desdeHoy?:boolean}} Agenda */
const DIAS_SEMANA = 7;
const DIAS = Array.from({ length: DIAS_SEMANA }, (_, indice) => indice + 1);
const CUARTO_DE_HORA = 15;
const MEDIA_HORA = 30;
const TRES_CUARTOS_DE_HORA = 45;
const HORA = 60;
const TIEMPOS = [CUARTO_DE_HORA, MEDIA_HORA, TRES_CUARTOS_DE_HORA, HORA];
const FECHA = /^\d{4}-\d{2}-\d{2}$/u;
const FECHA_LARGO = 10;
const hoy = () => fechaIso(partesEnZona(Date.now(), ZONA_BARCELONA));

/** @param {string} clave @param {string} clase @param {HTMLElement[]} opciones */
function grupo(clave, clase, opciones) {
  return crear(
    'fieldset',
    { className: 'rc-hoja-grupo' },
    escribir(crear('legend'), t(`agenda.${clave}`)),
    crear('div', { className: `rc-opciones ${clase}` }, ...opciones),
  );
}

/** @param {number} numero @param {Agenda|null} anterior */
function diasDisponibles(numero, anterior) {
  const dias = DIAS.map((valor) => {
    const input = crear('input', {
      type: 'checkbox',
      id: `dia-${numero}-${valor}`,
      checked: anterior?.dias.includes(valor) ?? false,
    });
    const rotulo = t(`agenda.dia.${valor}`);
    return { valor, input, rotulo, tarjeta: tarjetaPreferencia(input, rotulo) };
  });
  const todos = crear('input', { type: 'checkbox' });
  const actualizarTodos = () => {
    const marcados = dias.filter(({ input }) => input.checked).length;
    todos.checked = marcados === DIAS_SEMANA;
    todos.indeterminate = marcados > 0 && !todos.checked;
  };
  for (const { input } of dias) {
    input.addEventListener('change', actualizarTodos);
  }
  todos.addEventListener('change', () => {
    for (const { input } of dias) {
      input.checked = todos.checked;
    }
    actualizarTodos();
  });
  actualizarTodos();
  const vista = grupo('dias', 'rc-formacion-dias', [
    ...dias.map((d) => d.tarjeta),
    tarjetaPreferencia(todos, t('agenda.todos')),
  ]);
  return { dias, vista };
}

/** @param {number} numero @param {Agenda|null} anterior */
function tiempoDisponible(numero, anterior) {
  const guardado = anterior?.minutosPorDia ?? 0;
  const nombre = `tiempo-formacion-${numero}`;
  const tiempos = TIEMPOS.map((valor) => {
    const esAmpliado = valor === HORA;
    const minutos = esAmpliado ? Math.max(HORA, guardado) : valor;
    const input = crear('input', {
      type: 'radio',
      name: nombre,
      value: String(valor),
      checked: guardado === minutos,
    });
    const tarjeta = tarjetaPreferencia(input, t(esAmpliado ? 'agenda.minutos-mas' : `agenda.minutos.${valor}`));
    return { minutos, input, tarjeta };
  });
  const vista = grupo(
    'minutos',
    'rc-formacion-minutos',
    tiempos.map(({ tarjeta }) => tarjeta),
  );
  return { tiempos, vista };
}

/** @param {number} numero @param {Agenda|null} anterior @param {AbortSignal} signal */
function fechaParaBuscar(numero, anterior, signal) {
  const inicio = crear('input', { id: `inicio-${numero}`, type: 'hidden', value: anterior?.inicio ?? '' });
  const name = `fecha-formacion-${numero}`;
  const desdeHoy = crear('input', { type: 'radio', name, value: 'hoy', checked: anterior?.desdeHoy === true });
  const desdeFecha = crear('input', {
    type: 'radio',
    name,
    value: 'fecha',
    checked: Boolean(anterior && !anterior.desdeHoy),
  });
  const espacio = crear('div', { className: 'rc-formacion-calendario', hidden: true });
  /** @type {ReturnType<typeof crearCalendario> | undefined} */
  let calendario;
  function mostrarFecha() {
    espacio.hidden = !desdeFecha.checked;
    if (desdeFecha.checked && !calendario) {
      calendario = crearCalendario(inicio, { signal, vigente: () => !espacio.hidden, desde: hoy() });
      espacio.append(calendario.elemento);
    }
  }
  desdeHoy.addEventListener('change', mostrarFecha);
  desdeFecha.addEventListener('change', mostrarFecha);
  const vista = grupo('inicio', 'rc-formacion-fechas', [
    tarjetaPreferencia(desdeHoy, t('agenda.desde-hoy')),
    tarjetaPreferencia(desdeFecha, t('agenda.elegir-fecha')),
  ]);
  vista.append(inicio, espacio);
  mostrarFecha();
  return { inicio, desdeHoy, vista };
}

/** @param {number} numero @param {Agenda|null} anterior @param {AbortSignal} signal */
export function camposAgenda(numero, anterior, signal) {
  const dias = diasDisponibles(numero, anterior);
  const tiempo = tiempoDisponible(numero, anterior);
  const fecha = fechaParaBuscar(numero, anterior, signal);
  return {
    dias: dias.dias,
    tiempos: tiempo.tiempos,
    inicio: fecha.inicio,
    desdeHoy: fecha.desdeHoy,
    vistas: { dias: dias.vista, minutos: tiempo.vista, fecha: fecha.vista },
  };
}

/** @param {ReturnType<typeof camposAgenda>} campos */
export function leerFecha({ inicio, desdeHoy }) {
  const fecha = desdeHoy.checked ? hoy() : inicio.value;
  const utc = FECHA.test(fecha) ? Date.parse(`${fecha}T00:00:00Z`) : NaN;
  return Number.isFinite(utc) && new Date(utc).toISOString().slice(0, FECHA_LARGO) === fecha ? fecha : null;
}

/** @param {ReturnType<typeof camposAgenda>} campos */
export function respuestaFecha(campos) {
  if (campos.desdeHoy.checked) {
    return t('agenda.desde-hoy');
  }
  const fecha = leerFecha(campos);
  if (!fecha) {
    return null;
  }
  const partes = partesUtc(fechaUTC(fecha));
  return conVersiones({ es: fechaCompleta(partes, 'es'), ca: fechaCompleta(partes, 'ca') });
}

/** @param {ReturnType<typeof camposAgenda>} campos */
export function leerMinutos({ tiempos }) {
  return tiempos.find(({ input }) => input.checked)?.minutos ?? null;
}

/** @param {ReturnType<typeof camposAgenda>} campos @returns {Agenda|null} */
export function leerAgenda(campos) {
  const dias = campos.dias.filter((d) => d.input.checked).map((d) => d.valor);
  const minutosPorDia = leerMinutos(campos);
  const inicio = leerFecha(campos);
  if (!dias.length || minutosPorDia === null || !inicio) {
    return null;
  }
  return { dias, minutosPorDia, inicio, desdeHoy: campos.desdeHoy.checked };
}

/**
 * @param {{inicio:string}} agenda
 * @param {string} confirmadoEl
 */
export function inicioDeAgendaVigente(agenda, confirmadoEl) {
  return inicioNoAnterior(agenda.inicio, confirmadoEl);
}
