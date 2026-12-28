import { clave, infinitivosPosibles } from '../../../../../src/ia/infinitivo.ts';
import { formaComun, palabrasDe } from '../../busqueda/palabras.ts';

export interface TareaComparable {
  readonly id: string;
  readonly textos: readonly string[];
}

export type SimilitudDeTareas = (relato: string, tareas: readonly TareaComparable[]) => number[];

const MIN_PREFIJO = 5;
const MIN_PREFIJO_CORTA = 4;
const MAX_RESTO_CORTA = 2;
const SIN_VALOR = new Set(
  [
    ...['trabaj', 'treball', 'tare', 'tasc', 'person', 'activid', 'activitat', 'otr', 'altr', 'tip', 'cos', 'feina'],
    ...['tambien', 'tambe', 'cad', 'tod', 'tot', 'dia', 'muy', 'molt', 'hag', 'hac', 'fer', 'fem', 'estoy', 'est'],
    ...['hay', 'hi', 'ha', 'son', 'sobretot', 'sobre', 'cuand', 'quan', 'gent', 'empres', 'emprese'],
  ].map(formaComun),
);

function formasDe(palabra: string): string[] {
  const formas = new Set([formaComun(palabra)]);
  for (const infinitivo of infinitivosPosibles(palabra)) {
    formas.add(formaComun(clave(infinitivo)));
  }
  return [...formas].filter((f) => f.length >= MIN_PREFIJO_CORTA - 1 && !SIN_VALOR.has(f));
}

function prefijoComun(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) {
    i += 1;
  }
  return i;
}

export function mismaForma(a: string, b: string): boolean {
  if (a === b) {
    return true;
  }
  const comun = prefijoComun(a, b);
  const corta = Math.min(a.length, b.length);
  const larga = Math.max(a.length, b.length);
  return comun >= MIN_PREFIJO || (comun >= MIN_PREFIJO_CORTA && comun === corta && larga - corta <= MAX_RESTO_CORTA);
}

function formasDelTexto(texto: string): Set<string> {
  return new Set(
    palabrasDe(texto)
      .map(formaComun)
      .filter((f) => f.length >= MIN_PREFIJO_CORTA - 1 && !SIN_VALOR.has(f)),
  );
}

export function formasDelRelato(relato: string): string[][] {
  return [...new Set(palabrasDe(relato))].map(formasDe).filter((f) => f.length > 0);
}

export function formasDeLaTarea(tarea: TareaComparable): string[] {
  const todas = new Set<string>();
  for (const texto of tarea.textos) {
    for (const f of formasDelTexto(texto)) {
      todas.add(f);
    }
  }
  return [...todas];
}

export function aparece(formas: readonly string[], deLaTarea: readonly string[]): boolean {
  return formas.some((x) => deLaTarea.some((y) => mismaForma(x, y)));
}

export const similitudLexica: SimilitudDeTareas = (relato, tareas) => {
  const delRelato = formasDelRelato(relato);
  if (delRelato.length === 0 || tareas.length === 0) {
    return tareas.map(() => 0);
  }
  const formasPorTarea = tareas.map(formasDeLaTarea);
  const idf = delRelato.map((formas) => {
    const con = formasPorTarea.filter((f) => aparece(formas, f)).length;
    return con === 0 ? 0 : Math.log(1 + tareas.length / con);
  });
  return formasPorTarea.map((f) =>
    delRelato.reduce((suma, formas, i) => suma + (aparece(formas, f) ? (idf[i] ?? 0) : 0), 0),
  );
};
