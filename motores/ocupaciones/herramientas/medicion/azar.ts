import { createHash } from 'node:crypto';
import type { Atributos } from './tipos.ts';

const ESCALA_DEL_AZAR = 4294967296;
const CIFRAS_DEL_SUBGRUPO = 3;
const CIFRAS_DEL_SUBGRUPO_PRINCIPAL = 2;

export type Azar = (...partes: string[]) => number;

export function crearAzar(semilla: string | boolean | null): Azar {
  return (...partes) =>
    createHash('sha256')
      .update((semilla ? [`semilla ${semilla}`, ...partes] : partes).join('|'))
      .digest()
      .readUInt32BE(0) / ESCALA_DEL_AZAR;
}

export function vecinoDe(atributos: Atributos, grupo: string, clave: string, azar: Azar): string {
  const todos = Object.keys(atributos.grupos).filter((g) => g !== grupo);
  const tres = todos.filter((g) => g.slice(0, CIFRAS_DEL_SUBGRUPO) === grupo.slice(0, CIFRAS_DEL_SUBGRUPO));
  const dos = (): string[] =>
    todos.filter((g) => g.slice(0, CIFRAS_DEL_SUBGRUPO_PRINCIPAL) === grupo.slice(0, CIFRAS_DEL_SUBGRUPO_PRINCIPAL));
  const lista = tres.length ? tres : dos();
  return lista.length ? (lista[Math.floor(azar('vecino', clave) * lista.length)] ?? grupo) : grupo;
}
