import type { Direccion } from './tipos-informe-breve.ts';

const UMBRAL_DIRECCION = 1;

export function direccionDe(variacion: number | null): Direccion {
  if (variacion === null) {
    return 'sin-dato';
  }
  if (variacion >= UMBRAL_DIRECCION) {
    return 'sube';
  }
  return variacion <= -UMBRAL_DIRECCION ? 'baja' : 'estable';
}
