import { MS_POR_MINUTO } from '../comun/tiempo.ts';
import { leerCronDiario } from './configuracion-programada.ts';
import {
  type FalloProgramado,
  type FaseProgramada,
  leerFaseProgramada,
  leerMotivoFalloProgramado,
  type MotivoFalloProgramado,
  type ResultadoFalloProgramado,
} from './fallo-programado.ts';
import type { ConfianzaOidcGitHub } from './oidc-github.ts';
import {
  type EstadoTrabajos,
  esEnteroTrabajo,
  exigirTrabajo,
  leerEstadoTrabajos,
  objetoTrabajo,
  type TrabajoActualizacion,
} from './trabajos.ts';

export interface SolicitudTrabajoProgramado {
  readonly eventoEn: number;
  readonly cron: string;
  readonly recuperacion?: true;
  readonly reconciliada?: true;
}
export interface ResultadoReservaTrabajoProgramado {
  readonly revisarPaquetePendiente?: true;
  readonly estado:
    | 'nueva'
    | 'repetida'
    | 'pendiente-reconciliacion'
    | 'omitida-ocupado'
    | 'omitida-candidato'
    | 'omitida-tardia';
  readonly trabajos: EstadoTrabajos;
}
export interface AlmacenTrabajosProgramados {
  reservarTrabajoProgramado(
    solicitud: SolicitudTrabajoProgramado,
    confianza: ConfianzaOidcGitHub,
  ): Promise<ResultadoReservaTrabajoProgramado>;
  registrarFalloProgramado(fallo: FalloProgramado): Promise<ResultadoFalloProgramado>;
}
const MINUTOS_VENTANA = 360;
export const VENTANA_TRABAJO_PROGRAMADO_MS = MINUTOS_VENTANA * MS_POR_MINUTO;
export const MINUTOS_LIMITE_WORKFLOW_ACTUALIZAR = 421;
const MINUTOS_MARGEN_RESERVA = 13;
const MINUTOS_RESERVA_PROGRAMADA = MINUTOS_LIMITE_WORKFLOW_ACTUALIZAR + MINUTOS_MARGEN_RESERVA;
export const PLAZO_RESERVA_PROGRAMADA_MS = MINUTOS_RESERVA_PROGRAMADA * MS_POR_MINUTO;
export function trabajoEnPlazo(trabajo: Pick<TrabajoActualizacion, 'creadoEn'>, ahora: number): boolean {
  return ahora - trabajo.creadoEn <= PLAZO_RESERVA_PROGRAMADA_MS;
}
export function reservaProgramadaVencida(trabajo: Pick<TrabajoActualizacion, 'creadoEn' | 'estado'>, ahora: number) {
  return trabajo.estado !== 'terminado' && !trabajoEnPlazo(trabajo, ahora);
}

export type ResultadoEventoProgramado =
  | Exclude<ResultadoReservaTrabajoProgramado['estado'], 'repetida' | 'pendiente-reconciliacion'>
  | 'fallida';
export type MotivoEventoProgramado =
  | 'sin-trabajo-pendiente'
  | 'reserva-sin-inicio-liberada'
  | 'ejecucion-cerrada-sin-recibo'
  | 'candidato-en-plazo'
  | 'evento-fuera-de-ventana'
  | 'activacion-sin-resolver'
  | 'trabajo-en-plazo'
  | 'requiere-atencion'
  | 'evento-sin-consumir';
export interface EventoProgramado {
  readonly eventoEn: number;
  readonly registradoEn: number;
  readonly resultado: ResultadoEventoProgramado;
  readonly motivo: MotivoEventoProgramado;
  readonly fase: FaseProgramada | null;
  readonly motivoFallo: MotivoFalloProgramado | null;
}
export const MAX_EVENTOS_PROGRAMADOS = 60;
const MOTIVOS_POR_RESULTADO: Readonly<Record<ResultadoEventoProgramado, readonly MotivoEventoProgramado[]>> = {
  nueva: ['sin-trabajo-pendiente', 'reserva-sin-inicio-liberada', 'ejecucion-cerrada-sin-recibo'],
  'omitida-tardia': ['evento-fuera-de-ventana'],
  'omitida-candidato': ['activacion-sin-resolver', 'candidato-en-plazo'],
  'omitida-ocupado': ['trabajo-en-plazo', 'requiere-atencion'],
  fallida: ['evento-sin-consumir'],
};
function leerFalloDelEvento(resultado: ResultadoEventoProgramado, fase: unknown, motivoFallo: unknown) {
  if (fase === null && motivoFallo === null && resultado !== 'fallida') {
    return { fase: null, motivoFallo: null };
  }
  const leida = leerFaseProgramada(fase);
  exigirTrabajo(resultado === 'fallida' ? leida !== 'despacho' : resultado === 'nueva' && leida === 'despacho');
  return { fase: leida, motivoFallo: leerMotivoFalloProgramado(motivoFallo) };
}
export function leerEventoProgramado(entrada: unknown): EventoProgramado {
  const o = objetoTrabajo(entrada, 'eventoEn,fase,motivo,motivoFallo,registradoEn,resultado');
  exigirTrabajo(esEnteroTrabajo(o.eventoEn) && o.eventoEn > 0 && esEnteroTrabajo(o.registradoEn));
  exigirTrabajo(o.eventoEn <= o.registradoEn);
  const resultado = (Object.keys(MOTIVOS_POR_RESULTADO) as ResultadoEventoProgramado[]).find((r) => r === o.resultado);
  exigirTrabajo(resultado !== undefined);
  const motivo = MOTIVOS_POR_RESULTADO[resultado].find((m) => m === o.motivo);
  exigirTrabajo(motivo !== undefined);
  const fallo = leerFalloDelEvento(resultado, o.fase, o.motivoFallo);
  return Object.freeze({ eventoEn: o.eventoEn, registradoEn: o.registradoEn, resultado, motivo, ...fallo });
}
export function leerSolicitudTrabajoProgramado(entrada: unknown): SolicitudTrabajoProgramado {
  const incluye = (clave: string) => entrada !== null && typeof entrada === 'object' && Object.hasOwn(entrada, clave);
  const reconciliada = incluye('reconciliada');
  const recuperacion = incluye('recuperacion');
  const o = objetoTrabajo(
    entrada,
    `cron,eventoEn${reconciliada ? ',reconciliada' : ''}${recuperacion ? ',recuperacion' : ''}`,
  );
  exigirTrabajo(!recuperacion || o.recuperacion === true);
  exigirTrabajo(esEnteroTrabajo(o.eventoEn) && o.eventoEn > 0 && (!reconciliada || o.reconciliada === true));
  const cron = leerCronDiario(o.cron);
  const [minuto, hora] = cron.split(' ').map(Number);
  const fecha = new Date(o.eventoEn);
  exigirTrabajo(
    Number.isFinite(fecha.getTime()) &&
      fecha.getUTCMinutes() === minuto &&
      fecha.getUTCHours() === hora &&
      fecha.getUTCSeconds() === 0 &&
      fecha.getUTCMilliseconds() === 0,
  );
  return Object.freeze({
    eventoEn: o.eventoEn,
    cron,
    ...(reconciliada ? { reconciliada: true as const } : {}),
    ...(recuperacion ? { recuperacion: true as const } : {}),
  });
}
export function leerResultadoReservaTrabajoProgramado(entrada: unknown): ResultadoReservaTrabajoProgramado {
  const pendiente =
    entrada !== null && typeof entrada === 'object' && Object.hasOwn(entrada, 'revisarPaquetePendiente');
  const o = objetoTrabajo(entrada, pendiente ? 'estado,revisarPaquetePendiente,trabajos' : 'estado,trabajos');
  exigirTrabajo(!pendiente || (o.estado === 'nueva' && o.revisarPaquetePendiente === true));
  exigirTrabajo(
    o.estado === 'nueva' ||
      o.estado === 'repetida' ||
      o.estado === 'pendiente-reconciliacion' ||
      o.estado === 'omitida-ocupado' ||
      o.estado === 'omitida-candidato' ||
      o.estado === 'omitida-tardia',
  );
  const trabajos = leerEstadoTrabajos(o.trabajos);
  if (o.estado === 'nueva') {
    exigirTrabajo(
      trabajos.ultimoTrabajo?.accion === 'comprobar-programada' &&
        trabajos.ultimoTrabajo.estado === 'despacho-incierto' &&
        trabajos.ultimoTrabajo.revisionReserva === trabajos.revision,
    );
  }
  return Object.freeze({
    estado: o.estado,
    trabajos,
    ...(pendiente ? { revisarPaquetePendiente: true as const } : {}),
  });
}
