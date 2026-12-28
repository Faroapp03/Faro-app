import { diaUtc, MS_POR_MINUTO } from '../comun/tiempo.ts';
import { ACCIONES_DEMANDA, type AccionDemanda, type ConfiguracionDemanda } from './configuracion-demanda.ts';

export const MARGEN_MIN_POR_TRABAJO = 15;

export interface TrabajoDelHistorial {
  readonly en: number;
  readonly accion: AccionDemanda | null;
  readonly minutos: number | null;
}
export type MotivoTopes = 'separacion' | 'tope_dia' | 'tope_mes' | 'presupuesto';
export type DecisionTopes =
  | { readonly decision: 'admitida' }
  | { readonly decision: 'rechazada'; readonly motivo: MotivoTopes };

const ERROR = 'Datos de los topes de demanda no válidos';
const LONGITUD_MES_ISO = 7;
const ADMITIDA: DecisionTopes = Object.freeze({ decision: 'admitida' });

function rechazada(motivo: MotivoTopes): DecisionTopes {
  return Object.freeze({ decision: 'rechazada', motivo });
}
function esAccionDemanda(valor: unknown): valor is AccionDemanda {
  return (ACCIONES_DEMANDA as readonly unknown[]).includes(valor);
}
function comprobarEntrada(accion: unknown, ahora: number, historial: readonly TrabajoDelHistorial[]): void {
  if (!esAccionDemanda(accion) || !Number.isSafeInteger(ahora) || ahora < 0 || !Array.isArray(historial)) {
    throw new Error(ERROR);
  }
  for (const trabajo of historial) {
    if (
      !Number.isSafeInteger(trabajo.en) ||
      trabajo.en < 0 ||
      trabajo.en > ahora ||
      (trabajo.accion !== null && !esAccionDemanda(trabajo.accion)) ||
      (trabajo.minutos !== null && (!Number.isSafeInteger(trabajo.minutos) || trabajo.minutos < 0))
    ) {
      throw new Error(ERROR);
    }
  }
}
function diasRestantesDelMes(ahora: number): number {
  const fecha = new Date(ahora);
  const ultimoDia = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth() + 1, 0)).getUTCDate();
  return ultimoDia - fecha.getUTCDate();
}
function minutosDeUnCiclo(configuracion: ConfiguracionDemanda): number {
  return configuracion.reservaProgramadaMin + MARGEN_MIN_POR_TRABAJO;
}
function costeEstimado(
  accion: AccionDemanda | null,
  delMes: readonly TrabajoDelHistorial[],
  configuracion: ConfiguracionDemanda,
): number {
  const medidos = delMes.flatMap((t) => (t.accion === accion && t.minutos !== null ? [t.minutos] : []));
  return Math.max(minutosDeUnCiclo(configuracion), ...medidos);
}
function cabeEnElPresupuesto(
  configuracion: ConfiguracionDemanda,
  accion: AccionDemanda,
  ahora: number,
  delMes: readonly TrabajoDelHistorial[],
): boolean {
  if (configuracion.presupuestoMinMes === null) {
    return true;
  }
  const hoy = diaUtc(ahora);
  const gastados = delMes.reduce((suma, t) => suma + (t.minutos ?? costeEstimado(t.accion, delMes, configuracion)), 0);
  const programadoDeHoy = delMes.some((t) => t.accion === null && diaUtc(t.en) === hoy);
  const ciclosPendientes = diasRestantesDelMes(ahora) + (programadoDeHoy ? 0 : 1);
  const reservados = ciclosPendientes * minutosDeUnCiclo(configuracion);
  return gastados + costeEstimado(accion, delMes, configuracion) + reservados <= configuracion.presupuestoMinMes;
}

export function decidirTopes(
  configuracion: ConfiguracionDemanda,
  accion: AccionDemanda,
  ahora: number,
  historial: readonly TrabajoDelHistorial[],
): DecisionTopes {
  comprobarEntrada(accion, ahora, historial);
  const solicitudes = historial.filter((t) => t.accion !== null);
  const ultima = Math.max(-Infinity, ...solicitudes.map((t) => t.en));
  if (ahora - ultima < configuracion.separacionMin * MS_POR_MINUTO) {
    return rechazada('separacion');
  }
  const hoy = diaUtc(ahora);
  if (solicitudes.filter((t) => diaUtc(t.en) === hoy).length >= configuracion.maxDia) {
    return rechazada('tope_dia');
  }
  const mes = hoy.slice(0, LONGITUD_MES_ISO);
  const delMes = historial.filter((t) => diaUtc(t.en).startsWith(mes));
  if (delMes.filter((t) => t.accion === accion).length >= configuracion.maxMes[accion]) {
    return rechazada('tope_mes');
  }
  return cabeEnElPresupuesto(configuracion, accion, ahora, delMes) ? ADMITIDA : rechazada('presupuesto');
}
