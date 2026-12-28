import { type ConfianzaOidcGitHub, leerConfianzaOidcGitHub } from './oidc-github.ts';
import type { AutoridadActivacion } from './recuperacion-activacion.ts';
import {
  esEnteroTrabajo,
  esIdEjecucion,
  exigirTrabajo,
  leerReferenciaTrabajo,
  objetoTrabajo,
  type ReferenciaTrabajo,
  type TrabajoPrivado,
} from './trabajos.ts';
import { type AnteriorActivacion, formaObservada, leerAnterior } from './versiones-activacion.ts';

export interface ReintentoActivacion extends ReferenciaTrabajo {
  readonly runId: string;
  readonly confianza: ConfianzaOidcGitHub;
  readonly abandonadaEn: number;
  readonly observado: AnteriorActivacion;
}
export type ReintentoDescartado = 'sin-artefacto';
export interface ReintentoDe extends ReferenciaTrabajo {
  readonly runId: string;
  readonly huellaRecibo: string;
}
export interface SolicitudReintentoActivacion extends ReferenciaTrabajo {
  readonly runId: string;
  readonly revisionEsperada: number;
  readonly reintentoDe: ReintentoDe;
  readonly descartado?: ReintentoDescartado;
}
function referencia(o: Record<string, unknown>): ReferenciaTrabajo & { readonly runId: string } {
  const r = leerReferenciaTrabajo({ solicitudId: o.solicitudId, revisionReserva: o.revisionReserva });
  exigirTrabajo(esIdEjecucion(o.runId));
  return { ...r, runId: o.runId };
}
export function mismoOrigen(a: ConfianzaOidcGitHub, b: ConfianzaOidcGitHub): boolean {
  return (
    a.audiencia === b.audiencia &&
    a.repositorioId === b.repositorioId &&
    a.propietarioId === b.propietarioId &&
    a.ref === b.ref &&
    a.workflowRef === b.workflowRef
  );
}
export function leerReintento(entrada: unknown, trabajo: TrabajoPrivado, creadoEn: number): ReintentoActivacion {
  const o = objetoTrabajo(entrada, 'abandonadaEn,confianza,observado,revisionReserva,runId,solicitudId');
  const r = referencia(o);
  const confianza = leerConfianzaOidcGitHub(o.confianza);
  exigirTrabajo(mismoOrigen(confianza, trabajo.confianza) && r.revisionReserva > trabajo.revisionReserva);
  exigirTrabajo(
    esEnteroTrabajo(o.abandonadaEn) && o.abandonadaEn >= trabajo.actualizadoEn && o.abandonadaEn <= creadoEn,
  );
  return Object.freeze({ ...r, confianza, abandonadaEn: o.abandonadaEn, observado: leerAnterior(o.observado) });
}
export function leerSolicitudReintentoActivacion(entrada: unknown): SolicitudReintentoActivacion {
  const descartado = entrada !== null && typeof entrada === 'object' && Object.hasOwn(entrada, 'descartado');
  const o = objetoTrabajo(
    entrada,
    `${descartado ? 'descartado,' : ''}reintentoDe,revisionEsperada,revisionReserva,runId,solicitudId`,
  );
  exigirTrabajo(!descartado || o.descartado === 'sin-artefacto');
  const d = objetoTrabajo(o.reintentoDe, 'huellaRecibo,revisionReserva,runId,solicitudId');
  exigirTrabajo(esEnteroTrabajo(o.revisionEsperada) && o.revisionEsperada < Number.MAX_SAFE_INTEGER);
  exigirTrabajo(typeof d.huellaRecibo === 'string' && /^[0-9a-f]{64}$/.test(d.huellaRecibo));
  return Object.freeze({
    ...referencia(o),
    revisionEsperada: o.revisionEsperada,
    reintentoDe: Object.freeze({ ...referencia(d), huellaRecibo: d.huellaRecibo }),
    ...(descartado ? { descartado: 'sin-artefacto' as const } : {}),
  });
}
export function autoridadActivacion(a: {
  readonly trabajo: TrabajoPrivado;
  readonly reintento?: ReintentoActivacion;
}): AutoridadActivacion {
  return a.reintento ?? a.trabajo;
}
export function leerAmpliaciones(
  o: Record<string, unknown>,
  trabajo: TrabajoPrivado,
  creadoEn: number,
): { reintento?: ReintentoActivacion; revisionTrabajos?: number; reintentoDescartado?: ReintentoDescartado } {
  const reintento = Object.hasOwn(o, 'reintento') ? leerReintento(o.reintento, trabajo, creadoEn) : undefined;
  exigirTrabajo(!reintento || formaObservada(reintento.observado, Object.hasOwn(o, 'versionIdCursos')));
  const descartado = Object.hasOwn(o, 'reintentoDescartado') ? leerDescartado(o) : undefined;
  const revisionTrabajos = Object.hasOwn(o, 'revisionTrabajos')
    ? leerRevisionTrabajos(o.revisionTrabajos, reintento ?? trabajo)
    : undefined;
  return {
    ...(reintento ? { reintento } : {}),
    ...(revisionTrabajos === undefined ? {} : { revisionTrabajos }),
    ...(descartado ? { reintentoDescartado: descartado } : {}),
  };
}
function leerDescartado(o: Record<string, unknown>): ReintentoDescartado {
  exigirTrabajo(o.reintentoDescartado === 'sin-artefacto' && o.fase === 'abandonada' && !Object.hasOwn(o, 'reintento'));
  const abandono = o.abandono;
  exigirTrabajo(
    abandono !== null &&
      typeof abandono === 'object' &&
      Object.getOwnPropertyDescriptor(abandono, 'motivo')?.value === 'rechazo-previo',
  );
  return 'sin-artefacto';
}
export function leerRevisionTrabajos(entrada: unknown, trabajo: Pick<ReferenciaTrabajo, 'revisionReserva'>): number {
  exigirTrabajo(esEnteroTrabajo(entrada) && entrada >= trabajo.revisionReserva);
  return entrada;
}
