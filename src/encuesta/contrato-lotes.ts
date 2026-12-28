import {
  entero,
  exigirContrato,
  HUELLA,
  ID_LOTE,
  leerNombreLote,
  leerTipo,
  MAX_CODIGOS_POR_LOTE,
  MIN_CODIGOS_POR_LOTE,
  objetoCerrado,
} from './contrato.ts';
import type { TipoDeCodigo } from './cuestionario.ts';

export interface SolicitudCrearLote {
  readonly tipo: TipoDeCodigo;
  readonly cantidad: number;
  readonly compartido: boolean;
  readonly nombre: string | null;
}
export interface LoteNuevo {
  readonly id: string;
  readonly tipo: TipoDeCodigo;
  readonly nombre: string | null;
  readonly huellas: readonly string[];
  readonly respuestasMaximas?: number;
}
export function emitidosDe(lote: LoteNuevo): number {
  return lote.respuestasMaximas ?? lote.huellas.length;
}
export class LoteDemasiadoPequeno extends Error {
  override readonly name = 'LoteDemasiadoPequeno';
  constructor() {
    super('El lote pide menos códigos que el mínimo');
  }
}
function opcionalesDe(entrada: unknown, claves: readonly string[]): string[] {
  return claves.filter((clave) => entrada !== null && typeof entrada === 'object' && Object.hasOwn(entrada, clave));
}
export function leerSolicitudCrearLote(entrada: unknown): SolicitudCrearLote {
  const opcionales = opcionalesDe(entrada, ['nombre', 'compartido']);
  const o = objetoCerrado(entrada, ['tipo', 'cantidad', ...opcionales]);
  const nombre = opcionales.includes('nombre') ? leerNombreLote(o.nombre) : null;
  const compartido = opcionales.includes('compartido') ? o.compartido : false;
  exigirContrato(typeof compartido === 'boolean');
  exigirContrato(entero(o.cantidad) && o.cantidad <= MAX_CODIGOS_POR_LOTE);
  const tipo = leerTipo(o.tipo);
  if (o.cantidad < MIN_CODIGOS_POR_LOTE) {
    throw new LoteDemasiadoPequeno();
  }
  return { tipo, cantidad: o.cantidad, compartido, nombre };
}
function enRangoDeLote(valor: unknown): valor is number {
  return entero(valor) && valor >= MIN_CODIGOS_POR_LOTE && valor <= MAX_CODIGOS_POR_LOTE;
}
export function leerLoteNuevo(entrada: unknown): LoteNuevo {
  const compartido = opcionalesDe(entrada, ['respuestasMaximas']);
  const o = objetoCerrado(entrada, ['id', 'tipo', 'nombre', 'huellas', ...compartido]);
  exigirContrato(typeof o.id === 'string' && ID_LOTE.test(o.id));
  const nombre = leerNombreLote(o.nombre);
  const respuestasMaximas = compartido.length === 0 ? null : o.respuestasMaximas;
  exigirContrato((compartido.length === 0 && respuestasMaximas === null) || enRangoDeLote(respuestasMaximas));
  exigirContrato(Array.isArray(o.huellas));
  exigirContrato(respuestasMaximas === null ? enRangoDeLote(o.huellas.length) : o.huellas.length === 1);
  const huellas = o.huellas.map((h: unknown) => {
    exigirContrato(typeof h === 'string' && HUELLA.test(h));
    return h;
  });
  exigirContrato(huellas.every((h, i) => i === 0 || (huellas[i - 1] as string) < h));
  const lote = { id: o.id, tipo: leerTipo(o.tipo), nombre, huellas };
  return respuestasMaximas === null ? lote : { ...lote, respuestasMaximas };
}
