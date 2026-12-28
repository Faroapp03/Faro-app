import type { Extension } from './extension.ts';
import { EXTENSIONES } from './extensiones.ts';

export type VarianteRecorrido = 'real' | 'demo';

export interface EntradaRecorrido {
  readonly id: VarianteRecorrido;
  readonly rutaPublica: string;
  coincide(ruta: string): boolean;
}
const ENTRADA_REAL: EntradaRecorrido = {
  id: 'real',
  rutaPublica: 'recorrido.html',
  coincide: (ruta) => ruta === '/recorrido' || ruta === '/recorrido.html',
};
function entradaDeExtension({ id, entrada, rutasProtegidas }: Extension): EntradaRecorrido {
  return {
    id,
    rutaPublica: entrada,
    coincide: (ruta) =>
      rutasProtegidas.some((protegida) =>
        protegida.endsWith('/') ? ruta === protegida.slice(0, -1) || ruta.startsWith(protegida) : ruta === protegida,
      ),
  };
}
export const VARIANTES_RECORRIDO: readonly EntradaRecorrido[] = Object.freeze([
  ENTRADA_REAL,
  ...EXTENSIONES.map(entradaDeExtension),
]);
export function rutaDeVariante(variante: VarianteRecorrido): string {
  const entrada = VARIANTES_RECORRIDO.find(({ id }) => id === variante);
  if (!entrada) {
    throw new Error('Variante no instalada');
  }
  return `/${entrada.rutaPublica}`;
}
export function varianteInstalada(variante: VarianteRecorrido): boolean {
  return VARIANTES_RECORRIDO.some(({ id }) => id === variante);
}
