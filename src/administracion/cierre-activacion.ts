import type { ResultadoTransicionActivacion } from './activacion.ts';
import type { IdentidadEjecucionGitHub } from './oidc-github.ts';
import { MINUTOS_LIMITE_WORKFLOW_ACTUALIZAR } from './programacion-trabajos.ts';
import type { EvidenciaIntentoActivacionCompletado } from './recuperacion-activacion.ts';
import {
  esEnteroTrabajo,
  exigirTrabajo,
  leerReferenciaTrabajo,
  objetoTrabajo,
  type ReferenciaTrabajo,
} from './trabajos.ts';
import { type AnteriorActivacion, leerAnterior } from './versiones-activacion.ts';

const MS_POR_MINUTO = 60_000;
export const PLAZO_CIERRE_MS = MINUTOS_LIMITE_WORKFLOW_ACTUALIZAR * MS_POR_MINUTO;
export interface CierreActivacion {
  readonly trabajo: ReferenciaTrabajo;
  readonly revisionActivacion: number;
  readonly caducaEn: number;
  readonly estado: 'solicitado' | 'web-cambiada';
  readonly observado: AnteriorActivacion | null;
}
export interface SolicitudCierreActivacion {
  readonly revisionEsperada: number;
  readonly trabajo: ReferenciaTrabajo;
  readonly caducaEn: number;
}
export interface RegistroCierreActivacion extends ReferenciaTrabajo {
  readonly runId: string;
  readonly revisionEsperada: number;
  readonly observado: AnteriorActivacion;
}
function entero(valor: unknown): number {
  exigirTrabajo(esEnteroTrabajo(valor) && valor < Number.MAX_SAFE_INTEGER);
  return valor;
}
export function leerCierre(entrada: unknown, revision: number): CierreActivacion {
  const o = objetoTrabajo(entrada, 'caducaEn,estado,observado,revisionActivacion,trabajo');
  exigirTrabajo(o.estado === 'solicitado' || o.estado === 'web-cambiada');
  exigirTrabajo((o.observado === null) === (o.estado === 'solicitado'));
  const revisionActivacion = entero(o.revisionActivacion);
  exigirTrabajo(revisionActivacion <= revision);
  return Object.freeze({
    trabajo: leerReferenciaTrabajo(o.trabajo),
    revisionActivacion,
    caducaEn: entero(o.caducaEn),
    estado: o.estado,
    observado: o.observado === null ? null : leerAnterior(o.observado),
  });
}
export function leerSolicitudCierreActivacion(entrada: unknown): SolicitudCierreActivacion {
  const o = objetoTrabajo(entrada, 'caducaEn,revisionEsperada,trabajo');
  return Object.freeze({
    revisionEsperada: entero(o.revisionEsperada),
    trabajo: leerReferenciaTrabajo(o.trabajo),
    caducaEn: entero(o.caducaEn),
  });
}
export function leerRegistroCierreActivacion(entrada: unknown): RegistroCierreActivacion {
  const o = objetoTrabajo(entrada, 'observado,revisionEsperada,revisionReserva,runId,solicitudId');
  const referencia = leerReferenciaTrabajo({ solicitudId: o.solicitudId, revisionReserva: o.revisionReserva });
  exigirTrabajo(typeof o.runId === 'string' && /^[1-9]\d{0,19}$/.test(o.runId));
  return Object.freeze({
    ...referencia,
    runId: o.runId,
    revisionEsperada: entero(o.revisionEsperada),
    observado: leerAnterior(o.observado),
  });
}
export interface AlmacenCierreActivacion {
  solicitarCierreActivacion(solicitud: SolicitudCierreActivacion): Promise<ResultadoTransicionActivacion>;
  cerrarActivacionSolicitada(
    registro: RegistroCierreActivacion,
    identidad: IdentidadEjecucionGitHub,
    fin: EvidenciaIntentoActivacionCompletado,
  ): Promise<ResultadoTransicionActivacion>;
}
export function admiteCierreActivacion(almacen: object): almacen is AlmacenCierreActivacion {
  return (
    'solicitarCierreActivacion' in almacen &&
    typeof almacen.solicitarCierreActivacion === 'function' &&
    'cerrarActivacionSolicitada' in almacen &&
    typeof almacen.cerrarActivacionSolicitada === 'function'
  );
}
