import type { DatosFormacion, NivelActic } from '../../../compartido/contratos/tipos-formacion.ts';

export const CRITERIO_DIGITAL_TRANSVERSAL = {
  area: 'CTRD',
  nombre: 'INTELIGENCIA ARTIFICIAL',
  niveles: ['1', '2'],
} as const;

export const ADENDA_DIGITAL_TRANSVERSAL = {
  fecha: '2026-10-06',
  areas: ['CTRD', 'IFCT'],
  nombres: ['INTELIGENCIA ARTIFICIAL', 'IA', 'CHATGPT', 'COPILOT'],
  niveles: ['1', '2'],
  nivelesParaIrMasAlla: ['3'],
} as const;

export const CRITERIO_VIGENTE: CriterioDigitalTransversal = ADENDA_DIGITAL_TRANSVERSAL;

export const NIVELES_ACTIC_DEL_TRAMO: Readonly<Record<TramoDelBloque, readonly NivelActic[]>> = {
  'para-empezar': ['basico'],
  'para-ir-mas-alla': ['medio', 'avanzado'],
};

const LETRAS_AREA = 4;

const MARCAS_DIACRITICAS = /\p{M}/gu;

function comoLiteral(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const NOMBRA_ALGUNA = new RegExp(
  `(^|[^\\p{L}\\d])(${ADENDA_DIGITAL_TRANSVERSAL.nombres.map(comoLiteral).join('|')})(?=$|[^\\p{L}\\d])`,
  'u',
);

export type CriterioDigitalTransversal = typeof CRITERIO_DIGITAL_TRANSVERSAL | typeof ADENDA_DIGITAL_TRANSVERSAL;
export type TramoDelBloque = 'para-empezar' | 'para-ir-mas-alla';

type EspecialidadOficial = DatosFormacion['especialidades'][string];

function incluye(lista: readonly string[], valor: string): boolean {
  return lista.includes(valor);
}

function nombraAlguna(nombre: string): boolean {
  return NOMBRA_ALGUNA.test(nombre.toUpperCase().normalize('NFD').replace(MARCAS_DIACRITICAS, ''));
}

function tramoOriginal(codigo: string, especialidad: EspecialidadOficial): TramoDelBloque | null {
  const { area, nombre, niveles } = CRITERIO_DIGITAL_TRANSVERSAL;
  const entra =
    codigo.slice(0, LETRAS_AREA) === area &&
    especialidad.nombre.toUpperCase().includes(nombre) &&
    incluye(niveles, especialidad.nivel);
  return entra ? 'para-empezar' : null;
}

function tramoDeLaAdenda(codigo: string, especialidad: EspecialidadOficial): TramoDelBloque | null {
  const { areas, niveles, nivelesParaIrMasAlla } = ADENDA_DIGITAL_TRANSVERSAL;
  if (!incluye(areas, codigo.slice(0, LETRAS_AREA))) {
    return null;
  }
  if (!nombraAlguna(especialidad.nombre)) {
    return null;
  }
  if (incluye(niveles, especialidad.nivel)) {
    return 'para-empezar';
  }
  return incluye(nivelesParaIrMasAlla, especialidad.nivel) ? 'para-ir-mas-alla' : null;
}

export function tramoDelBloque(
  codigo: string,
  especialidad: EspecialidadOficial,
  criterio: CriterioDigitalTransversal,
): TramoDelBloque | null {
  return 'fecha' in criterio ? tramoDeLaAdenda(codigo, especialidad) : tramoOriginal(codigo, especialidad);
}
