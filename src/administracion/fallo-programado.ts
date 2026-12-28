import { PlazoAgotado } from '../api/errores.ts';
import { dentroDelPlazo } from '../api/plazo.ts';
import { esEnteroTrabajo, exigirTrabajo, objetoTrabajo } from './estado-trabajos.js';

export const FASES_PROGRAMADAS = [
  'configuracion',
  'validacion',
  'preparacion',
  'reconciliacion',
  'reserva',
  'despacho',
] as const;
export type FaseProgramada = (typeof FASES_PROGRAMADAS)[number];
export const MOTIVOS_FALLO_PROGRAMADO = ['error', 'plazo-agotado'] as const;
export type MotivoFalloProgramado = (typeof MOTIVOS_FALLO_PROGRAMADO)[number];
export const PLAZO_REGISTRO_FALLO_MS = 3000;
export interface FalloProgramado {
  readonly eventoEn: number;
  readonly fase: FaseProgramada;
  readonly motivo: MotivoFalloProgramado;
}
export interface ResultadoFalloProgramado {
  readonly estado: 'registrado' | 'repetida';
}
export interface RegistroFallosProgramados {
  registrarFalloProgramado(fallo: FalloProgramado): Promise<ResultadoFalloProgramado>;
}
export function leerFaseProgramada(entrada: unknown): FaseProgramada {
  const fase = FASES_PROGRAMADAS.find((f) => f === entrada);
  exigirTrabajo(fase !== undefined);
  return fase;
}
export function leerMotivoFalloProgramado(entrada: unknown): MotivoFalloProgramado {
  const motivo = MOTIVOS_FALLO_PROGRAMADO.find((m) => m === entrada);
  exigirTrabajo(motivo !== undefined);
  return motivo;
}
export function leerFalloProgramado(entrada: unknown): FalloProgramado {
  const o = objetoTrabajo(entrada, 'eventoEn,fase,motivo');
  exigirTrabajo(esEnteroTrabajo(o.eventoEn) && o.eventoEn > 0);
  return Object.freeze({
    eventoEn: o.eventoEn,
    fase: leerFaseProgramada(o.fase),
    motivo: leerMotivoFalloProgramado(o.motivo),
  });
}
export function leerResultadoFalloProgramado(entrada: unknown): ResultadoFalloProgramado | undefined {
  const o = objetoTrabajo(entrada, 'estado');
  return o.estado === 'registrado' || o.estado === 'repetida' ? Object.freeze({ estado: o.estado }) : undefined;
}
export function motivoDeLaCausa(causa: unknown, senal?: AbortSignal): MotivoFalloProgramado {
  return causa instanceof PlazoAgotado || senal?.reason instanceof PlazoAgotado ? 'plazo-agotado' : 'error';
}
export class FalloProgramadoAnotado extends Error {
  readonly fase: FaseProgramada;
  readonly registrado: boolean;
  constructor(fase: FaseProgramada, registrado: boolean, causa: unknown) {
    super('La actualización programada ha fallado', { cause: causa });
    this.fase = fase;
    this.registrado = registrado;
  }
}
export async function anotarFalloProgramado(
  registro: RegistroFallosProgramados | undefined,
  fallo: FalloProgramado,
): Promise<boolean> {
  if (!registro) {
    return false;
  }
  try {
    await dentroDelPlazo(() => registro.registrarFalloProgramado(fallo), PLAZO_REGISTRO_FALLO_MS);
    return true;
  } catch {
    return false;
  }
}
