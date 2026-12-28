import type { Indice } from './indice.ts';

const MIN_OCUPACIONES_DE_UNA_EXPRESION = 3;

const parejasPorIndice = new WeakMap<Indice, ReadonlyMap<string, number>>();

function clave(una: string, otra: string): string {
  return `${una} ${otra}`;
}

function parejasDelIndice(indice: Indice): ReadonlyMap<string, number> {
  const guardadas = parejasPorIndice.get(indice);
  if (guardadas) {
    return guardadas;
  }
  const parejas = new Map<string, number>();
  for (const ocupacion of indice.ocupaciones) {
    const suyas = new Set<string>();
    for (const nombre of ocupacion.nombres) {
      for (let i = 1; i < nombre.length; i++) {
        suyas.add(clave(nombre[i - 1] as string, nombre[i] as string));
      }
    }
    for (const pareja of suyas) {
      parejas.set(pareja, (parejas.get(pareja) ?? 0) + 1);
    }
  }
  parejasPorIndice.set(indice, parejas);
  return parejas;
}

export function expresionesFijas(indice: Indice, palabras: readonly string[]): [string, string][] {
  const parejas = parejasDelIndice(indice);
  const fijas: [string, string][] = [];
  for (let i = 1; i < palabras.length; i++) {
    const una = palabras[i - 1] as string;
    const otra = palabras[i] as string;
    if (una !== otra && (parejas.get(clave(una, otra)) ?? 0) >= MIN_OCUPACIONES_DE_UNA_EXPRESION) {
      fijas.push([una, otra]);
    }
  }
  return fijas;
}
