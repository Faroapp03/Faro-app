import { compararPorCodigo } from '../comun/orden.js';
import type { Datos, PoliticaReferencias, Referencia } from './tipos-paquete.ts';

export const MAX_REFERENCIAS = 40;

const CIFRAS_DEL_SUBGRUPO = 3;

export type BaseDeLaEstimacion = 'ocupacion' | 'subgrupo' | 'oit';

interface ReferenciasDeLaOcupacion {
  refs: Referencia[];
  base: Exclude<BaseDeLaEstimacion, 'oit'>;
}

interface TareaConNota {
  readonly id: string;
  readonly texto: string;
  readonly nota: number;
  readonly isco08: string;
}

const tareasPorDatos = new WeakMap<Datos, readonly TareaConNota[]>();

function tareasConNota(datos: Datos): readonly TareaConNota[] {
  const guardadas = tareasPorDatos.get(datos);
  if (guardadas) {
    return guardadas;
  }
  const tareas = Object.entries(datos.oit.tareas).flatMap(([id, tarea]): TareaConNota[] =>
    tarea.nota === null ? [] : [{ id, texto: tarea.texto_en, nota: tarea.nota, isco08: tarea.isco08 }],
  );
  tareasPorDatos.set(datos, tareas);
  return tareas;
}

function repartidas(tareas: readonly TareaConNota[], cuantas: number): TareaConNota[] {
  const orden = [...tareas].sort((a, b) => a.nota - b.nota || compararPorCodigo(a.id, b.id));
  if (cuantas >= orden.length) {
    return orden;
  }
  if (cuantas <= 0) {
    return [];
  }
  if (cuantas === 1) {
    return [orden[Math.floor(orden.length / 2)] as TareaConNota];
  }
  return Array.from(
    { length: cuantas },
    (_, i) => orden[Math.round((i * (orden.length - 1)) / (cuantas - 1))] as TareaConNota,
  );
}

function comoReferencia(tarea: TareaConNota): Referencia {
  return { id: tarea.id, texto: tarea.texto, nota: tarea.nota };
}

function textoComparable(texto: string): string {
  return texto
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function descarteDe(datos: Datos, excluir?: string): (id: string) => boolean {
  const textoExcluido = excluir ? textoComparable(datos.oit.tareas[excluir]?.texto_en ?? '') : null;
  return (id) =>
    id === excluir ||
    (textoExcluido !== null && textoComparable(datos.oit.tareas[id]?.texto_en ?? '') === textoExcluido);
}

export function referenciasPara(
  datos: Datos,
  isco08: string,
  politica: PoliticaReferencias,
  excluir?: string,
): ReferenciasDeLaOcupacion | null {
  const descartada = descarteDe(datos, excluir);
  const todas = excluir ? tareasConNota(datos).filter((tarea) => !descartada(tarea.id)) : tareasConNota(datos);
  const subgrupo = isco08.slice(0, CIFRAS_DEL_SUBGRUPO);
  const propias = todas.filter((tarea) => tarea.isco08 === isco08);
  const hermanas = todas.filter(
    (tarea) => tarea.isco08 !== isco08 && tarea.isco08.slice(0, CIFRAS_DEL_SUBGRUPO) === subgrupo,
  );
  if (propias.length === 0) {
    if (hermanas.length === 0) {
      return null;
    }
    return { refs: repartidas(hermanas, MAX_REFERENCIAS).map(comoReferencia), base: 'subgrupo' };
  }
  const extra = politica === 'ampliada' ? repartidas(hermanas, MAX_REFERENCIAS - propias.length) : [];
  return { refs: [...propias, ...extra].map(comoReferencia), base: 'ocupacion' };
}

export function politicaEnVigor(datos: Datos, politica: PoliticaReferencias): PoliticaReferencias {
  return politica === 'oit' && !datos.vectores ? 'ampliada' : politica;
}

export function baseDeLaEstimacion(
  datos: Datos,
  isco08: string,
  politica: PoliticaReferencias,
): BaseDeLaEstimacion | null {
  const enVigor = politicaEnVigor(datos, politica);
  if (enVigor === 'oit') {
    return 'oit';
  }
  return referenciasPara(datos, isco08, enVigor)?.base ?? null;
}
