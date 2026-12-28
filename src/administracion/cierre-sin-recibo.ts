import type { AccionActualizacion } from './ejecutor-github.ts';
import {
  accion,
  exigirTrabajo,
  leerReferenciaTrabajo,
  leerUltimoFallo,
  objetoTrabajo,
  type ReferenciaTrabajo,
  type UltimoFallo,
} from './estado-trabajos.js';

export interface CierreSinRecibo extends ReferenciaTrabajo {
  readonly accion: AccionActualizacion;
  readonly ultimoFallo: UltimoFallo;
}
const CAMPOS = 'accion,revisionReserva,solicitudId,ultimoFallo';

export function esCierreSinRecibo(entrada: unknown): boolean {
  return (
    entrada !== null && typeof entrada === 'object' && Object.getOwnPropertyNames(entrada).sort().join(',') === CAMPOS
  );
}
export function leerCierreSinRecibo(entrada: unknown): CierreSinRecibo {
  const o = objetoTrabajo(entrada, CAMPOS);
  const referencia = leerReferenciaTrabajo({ solicitudId: o.solicitudId, revisionReserva: o.revisionReserva });
  exigirTrabajo(accion(o.accion));
  const ultimoFallo = leerUltimoFallo(o.ultimoFallo);
  exigirTrabajo(ultimoFallo.causa !== 'sin-resultado');
  return Object.freeze({ ...referencia, accion: o.accion, ultimoFallo });
}
