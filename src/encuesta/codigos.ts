import { sha256Hex } from '../comun/huella.ts';
import { EncuestaInvalida } from './contrato.ts';
import type { TipoDeCodigo } from './cuestionario.ts';

const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GRUPOS = 7;
const SIMBOLOS_POR_GRUPO = 4;
const MASCARA_SIMBOLO = 0b1_1111;
const RANGO_DE_LA_MUESTRA = 4_294_967_296;
const PREFIJOS: Readonly<Record<TipoDeCodigo, string>> = { participante: 'PART', profesional: 'PROF' };
const FORMATO = /^(PART|PROF)(-[0-9A-HJKMNP-TV-Z]{4}){7}$/;
export const BITS_DE_ALEATORIEDAD = GRUPOS * SIMBOLOS_POR_GRUPO * Math.log2(ALFABETO.length);

export function codigoNuevo(tipo: TipoDeCodigo): string {
  const bytes = crypto.getRandomValues(new Uint8Array(GRUPOS * SIMBOLOS_POR_GRUPO));
  const simbolos = Array.from(bytes, (byte) => ALFABETO[byte & MASCARA_SIMBOLO]);
  const grupos: string[] = [];
  for (let i = 0; i < GRUPOS; i += 1) {
    grupos.push(simbolos.slice(i * SIMBOLOS_POR_GRUPO, (i + 1) * SIMBOLOS_POR_GRUPO).join(''));
  }
  return [PREFIJOS[tipo], ...grupos].join('-');
}

export function leerCodigo(entrada: unknown): { readonly codigo: string; readonly tipo: TipoDeCodigo } {
  if (typeof entrada !== 'string' || !FORMATO.test(entrada)) {
    throw new EncuestaInvalida();
  }
  return { codigo: entrada, tipo: entrada.startsWith(PREFIJOS.profesional) ? 'profesional' : 'participante' };
}

export function huellaDelCodigo(codigo: string): string {
  return sha256Hex(codigo);
}

function enteroAlAzar(tope: number): number {
  const limite = Math.floor(RANGO_DE_LA_MUESTRA / tope) * tope;
  const muestra = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(muestra);
    const valor = muestra[0] ?? 0;
    if (valor < limite) {
      return valor % tope;
    }
  }
}
export function barajar<T>(lista: readonly T[]): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i -= 1) {
    const j = enteroAlAzar(i + 1);
    const elegido = copia[j] as T;
    copia[j] = copia[i] as T;
    copia[i] = elegido;
  }
  return copia;
}
