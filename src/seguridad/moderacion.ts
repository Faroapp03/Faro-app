import { BLOQUEAN_SI_ALTA, BLOQUEAN_SIEMPRE, PIDEN_AYUDA } from '../comun/categorias-moderacion.ts';
import type { Idioma } from '../comun/idioma.ts';
import { AVISO_AYUDA, AVISO_AYUDA_CA, AVISO_FUERA_DE_TEMA, AVISO_FUERA_DE_TEMA_CA, type Aviso } from './avisos.ts';

export type DecisionModeracion = 'seguir' | 'ayuda' | 'bloquear';

export const CONTENIDO_NO_ADMITIDO = 'contenido no admitido';

const PUNTUACION_ALTA = 0.8;

const AVISOS_DE_PARADA: Record<Idioma, Record<Exclude<DecisionModeracion, 'seguir'>, Aviso>> = {
  es: { ayuda: { tipo: 'ayuda', texto: AVISO_AYUDA }, bloquear: { tipo: 'fuera-de-tema', texto: AVISO_FUERA_DE_TEMA } },
  ca: {
    ayuda: { tipo: 'ayuda', texto: AVISO_AYUDA_CA },
    bloquear: { tipo: 'fuera-de-tema', texto: AVISO_FUERA_DE_TEMA_CA },
  },
};

interface ResultadoModeracion {
  categorias: string[];
  puntuaciones?: Record<string, number>;
}

export interface Moderador {
  moderar?(texto: string): Promise<ResultadoModeracion>;
}

export interface Moderado {
  categorias: string[];
  aviso: Aviso | null;
}

function esDe(lista: readonly string[], categoria: string): boolean {
  return lista.includes(categoria);
}

export function decidirModeracion(
  categorias: readonly string[],
  puntuaciones: Record<string, number> = {},
): DecisionModeracion {
  if (categorias.some((categoria) => esDe(PIDEN_AYUDA, categoria))) {
    return 'ayuda';
  }
  if (categorias.some((categoria) => esDe(BLOQUEAN_SIEMPRE, categoria))) {
    return 'bloquear';
  }
  const alta = (categoria: string): boolean => (puntuaciones[categoria] ?? 1) >= PUNTUACION_ALTA;
  if (categorias.some((categoria) => esDe(BLOQUEAN_SI_ALTA, categoria) && alta(categoria))) {
    return 'bloquear';
  }
  return 'seguir';
}

export async function moderarAntesDelModelo(
  moderador: Moderador,
  texto: string,
  idioma: Idioma = 'es',
): Promise<Moderado> {
  if (!moderador.moderar) {
    return { categorias: [], aviso: null };
  }
  const { categorias, puntuaciones } = await moderador.moderar(texto);
  const decision = decidirModeracion(categorias, puntuaciones);
  return { categorias, aviso: decision === 'seguir' ? null : { ...AVISOS_DE_PARADA[idioma][decision] } };
}
