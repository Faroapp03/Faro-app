import { FASES_CON_EFECTO, type FaseActivacion } from './fases-activacion.ts';
import { exigirTrabajo, objetoTrabajo } from './trabajos.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export interface VersionDesplegada {
  readonly versionId: string;
  readonly deploymentId: string;
}
export type AnteriorActivacion =
  | VersionDesplegada
  | { readonly principal: VersionDesplegada; readonly cursos: VersionDesplegada };
export const MOTIVOS_ABANDONO = ['a-mano', 'rechazo-previo', 'rechazo-proveedor'] as const;
export type MotivoAbandono = (typeof MOTIVOS_ABANDONO)[number];
export interface AbandonoActivacion {
  readonly motivo: MotivoAbandono;
  readonly observado: AnteriorActivacion;
}
function objeto(entrada: unknown, campos: string) {
  return objetoTrabajo(entrada, campos.split(',').sort().join(','));
}
export function leerIdVersionActivacion(entrada: unknown): string {
  exigirTrabajo(typeof entrada === 'string' && UUID.test(entrada));
  return entrada;
}
function leerVersionDesplegada(entrada: unknown): VersionDesplegada {
  const o = objeto(entrada, 'versionId,deploymentId');
  return Object.freeze({
    versionId: leerIdVersionActivacion(o.versionId),
    deploymentId: leerIdVersionActivacion(o.deploymentId),
  });
}
export function leerAnterior(entrada: unknown): AnteriorActivacion {
  exigirTrabajo(entrada !== null && typeof entrada === 'object');
  if (!Object.hasOwn(entrada, 'principal')) {
    return leerVersionDesplegada(entrada);
  }
  const o = objeto(entrada, 'principal,cursos');
  return Object.freeze({ principal: leerVersionDesplegada(o.principal), cursos: leerVersionDesplegada(o.cursos) });
}
export const MOTIVOS_DETENIDA = ['rechazo-previo', 'rechazo-proveedor'] as const;
export type MotivoDetenida = (typeof MOTIVOS_DETENIDA)[number];
export interface DetenidaActivacion {
  readonly motivo: MotivoDetenida;
  readonly observado: AnteriorActivacion | null;
}
export function leerDetenida(entrada: unknown): DetenidaActivacion {
  const o = objeto(entrada, 'motivo,observado');
  const motivo = MOTIVOS_DETENIDA.find((m) => m === o.motivo);
  exigirTrabajo(motivo !== undefined);
  return Object.freeze({ motivo, observado: o.observado === null ? null : leerAnterior(o.observado) });
}
export function formaObservada(observado: AnteriorActivacion | null, dosServicios: boolean): boolean {
  return observado === null || 'principal' in observado === dosServicios;
}
export function leerAbandono(entrada: unknown): AbandonoActivacion {
  const o = objeto(entrada, 'motivo,observado');
  const motivo = MOTIVOS_ABANDONO.find((m) => m === o.motivo);
  exigirTrabajo(motivo !== undefined);
  return Object.freeze({ motivo, observado: leerAnterior(o.observado) });
}
export function sirveLoAnterior(anterior: AnteriorActivacion, observado: AnteriorActivacion): boolean {
  if ('principal' in anterior) {
    return (
      'principal' in observado &&
      observado.principal.versionId === anterior.principal.versionId &&
      observado.cursos.versionId === anterior.cursos.versionId
    );
  }
  return !('principal' in observado) && observado.versionId === anterior.versionId;
}
export function leerCierres(
  o: Record<string, unknown>,
  fase: FaseActivacion,
): { abandono?: AbandonoActivacion; detenida?: DetenidaActivacion } {
  exigirTrabajo(Object.hasOwn(o, 'abandono') === (fase === 'abandonada'));
  const abandono = fase === 'abandonada' ? leerAbandono(o.abandono) : undefined;
  exigirTrabajo(!abandono || 'principal' in abandono.observado === Object.hasOwn(o, 'versionIdCursos'));
  const detenida = Object.hasOwn(o, 'detenida') ? leerDetenida(o.detenida) : undefined;
  exigirTrabajo(detenida === undefined || FASES_CON_EFECTO.includes(fase));
  exigirTrabajo(!detenida || formaObservada(detenida.observado, Object.hasOwn(o, 'versionIdCursos')));
  return { ...(abandono ? { abandono } : {}), ...(detenida ? { detenida } : {}) };
}
