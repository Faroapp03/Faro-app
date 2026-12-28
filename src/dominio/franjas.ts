import type { Guarda } from '../comun/json.ts';
import type { Tiempo } from './tipos-entrada.ts';
import type { Franja } from './tipos-informe.ts';

export const UMBRALES = { media: 0.4, alta: 0.6 } as const;

export const PESOS: Readonly<Record<Tiempo, number>> = Object.freeze({ mucho: 3, algo: 2, poco: 1 });

const ORDEN_FRANJA: Readonly<Record<Franja, number>> = { alta: 0, media: 1, baja: 2 };
const ORDEN_SIN_DATOS = 3;

const PASO_PORCENTAJE = 5;
const PORCENTAJE_TOTAL = 100;
const PASOS = PORCENTAJE_TOTAL / PASO_PORCENTAJE;

export const esFranja: Guarda<Franja> = (valor: unknown): valor is Franja =>
  typeof valor === 'string' && Object.hasOwn(ORDEN_FRANJA, valor);

export function ordenFranja(valorFranja: Franja | null): number {
  return valorFranja === null ? ORDEN_SIN_DATOS : ORDEN_FRANJA[valorFranja];
}

export function franja(valor: number): Franja {
  if (valor >= UMBRALES.alta) {
    return 'alta';
  }
  if (valor >= UMBRALES.media) {
    return 'media';
  }
  return 'baja';
}

export function franjasDelMargen(margen: readonly [number, number] | null): Franja[] {
  if (!margen) {
    return [];
  }
  const [inferior, superior] = margen;
  const posibles: Franja[] = [];
  if (inferior < UMBRALES.media) {
    posibles.push('baja');
  }
  if (superior >= UMBRALES.media && inferior < UMBRALES.alta) {
    posibles.push('media');
  }
  if (superior >= UMBRALES.alta) {
    posibles.push('alta');
  }
  return posibles;
}

export function reparto5<Clave extends string>(pesos: Readonly<Record<Clave, number>>): Record<Clave, number> {
  const claves = Object.keys(pesos) as Clave[];
  const total = claves.reduce((suma, clave) => suma + pesos[clave], 0);
  const reparto = Object.fromEntries(claves.map((clave) => [clave, 0])) as Record<Clave, number>;
  if (total === 0) {
    return reparto;
  }
  const restosEnteros =
    Number.isSafeInteger(total) &&
    claves.every((clave) => Number.isSafeInteger(pesos[clave]) && Number.isSafeInteger(pesos[clave] * PASOS));
  const cuotas = claves.map((clave) => {
    const exacto = restosEnteros ? (pesos[clave] * PASOS) / total : (pesos[clave] / total) * PASOS;
    const pasos = Math.floor(exacto);
    const resto = restosEnteros ? (pesos[clave] * PASOS) % total : exacto - pasos;
    return { clave, pasos, resto };
  });
  let pasosSinRepartir = PASOS - cuotas.reduce((suma, cuota) => suma + cuota.pasos, 0);
  const porResto = [...cuotas].sort((a, b) => b.resto - a.resto);
  for (const cuota of porResto) {
    if (pasosSinRepartir <= 0) {
      break;
    }
    cuota.pasos += 1;
    pasosSinRepartir -= 1;
  }
  for (const { clave, pasos } of cuotas) {
    reparto[clave] = pasos * PASO_PORCENTAJE;
  }
  return reparto;
}
