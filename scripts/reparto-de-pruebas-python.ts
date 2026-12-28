import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const PROCESOS_DE_PYTHON = 3;
export const DURACIONES_PYTHON = 'scripts/duraciones-pruebas-python.json';

export interface DuracionesPython {
  readonly origen: string;
  readonly segundos: Readonly<Record<string, number>>;
}

export interface LoteDePython {
  readonly modulos: readonly string[];
  readonly segundos: number;
}

export interface RepartoDePython {
  readonly lotes: readonly LoteDePython[];
  readonly sinDuracion: readonly string[];
  readonly mediana: number;
}

export function leerDuracionesPython(raiz: string): DuracionesPython {
  return JSON.parse(readFileSync(join(raiz, DURACIONES_PYTHON), 'utf8')) as DuracionesPython;
}

const CENTESIMAS = 100;

function porNombre(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

function mediana(valores: readonly number[]): number {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  if (orden.length === 0) {
    return 1;
  }
  return orden.length % 2 ? (orden[medio] ?? 1) : ((orden[medio - 1] ?? 1) + (orden[medio] ?? 1)) / 2;
}

export function repartirPruebasPython(
  modulos: readonly string[],
  segundos: Readonly<Record<string, number>>,
  procesos = PROCESOS_DE_PYTHON,
  ocupacionFinal = 0,
): RepartoDePython {
  const medidos = modulos.filter((modulo) => Object.hasOwn(segundos, modulo));
  const supuesta = mediana(medidos.map((modulo) => segundos[modulo] ?? 0));
  const duracion = (modulo: string): number => (Object.hasOwn(segundos, modulo) ? (segundos[modulo] ?? 0) : supuesta);
  const posicion = new Map(modulos.map((modulo, indice) => [modulo, indice]));
  const lotes = Array.from({ length: procesos }, (_, i) => ({
    modulos: [] as string[],
    segundos: 0,
    disponibleEn: i === procesos - 1 ? ocupacionFinal : 0,
  }));
  const porDuracion = [...modulos].sort((a, b) => duracion(b) - duracion(a) || porNombre(a, b));
  for (const modulo of porDuracion) {
    const destino = lotes.reduce((menor, lote) => (lote.disponibleEn < menor.disponibleEn ? lote : menor));
    destino.modulos.push(modulo);
    const tiempo = duracion(modulo);
    destino.segundos += tiempo;
    destino.disponibleEn += tiempo;
  }
  return {
    lotes: lotes
      .filter((lote) => lote.modulos.length > 0)
      .map((lote) => ({
        modulos: lote.modulos.sort((a, b) => (posicion.get(a) ?? 0) - (posicion.get(b) ?? 0)),
        segundos: Math.round(lote.segundos * CENTESIMAS) / CENTESIMAS,
      })),
    sinDuracion: modulos.filter((modulo) => !Object.hasOwn(segundos, modulo)),
    mediana: supuesta,
  };
}
