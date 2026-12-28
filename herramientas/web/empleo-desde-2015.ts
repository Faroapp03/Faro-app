import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const EXTRACTO = join(import.meta.dirname, 'empleo-desde-2015.json');

type Territorio = { anios: number[]; tasas: number[] };

export function tasaDeEmpleo(clave: 'cataluna' | 'ue'): Territorio {
  const territorio = (JSON.parse(readFileSync(EXTRACTO, 'utf8')) as Record<string, Partial<Territorio> | undefined>)[
    clave
  ];
  const { anios, tasas } = territorio ?? {};
  if (!anios?.length || !tasas || tasas.length !== anios.length || tasas.some((tasa) => typeof tasa !== 'number')) {
    throw new Error(`Falta la tasa de empleo de ${clave} en empleo-desde-2015.json`);
  }
  return { anios, tasas };
}
