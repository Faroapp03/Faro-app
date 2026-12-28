import type { Indice } from './indice.ts';

export const MIN_LETRAS = 6;
const LETRAS_PARA_DOS = 8;

const vocabularioPorInicial = new WeakMap<Indice, Map<string, string[]>>();

function porInicial(indice: Indice): Map<string, string[]> {
  const guardado = vocabularioPorInicial.get(indice);
  if (guardado) {
    return guardado;
  }
  const grupos = new Map<string, string[]>();
  for (const palabra of indice.vocabulario) {
    const inicial = palabra[0] as string;
    const grupo = grupos.get(inicial);
    if (grupo) {
      grupo.push(palabra);
    } else {
      grupos.set(inicial, [palabra]);
    }
  }
  vocabularioPorInicial.set(indice, grupos);
  return grupos;
}

const CONFUSIONES = new Set(['bv', 'gj', 'cz', 'sz', 'cs', 'iy', 'ck', 'kq', 'cq', 'lr', 'mn']);
const MEDIA_LETRA = 0.5;

function costeDeCambiar(x: string, y: string): number {
  if (x === y) {
    return 0;
  }
  return CONFUSIONES.has(x < y ? `${x}${y}` : `${y}${x}`) ? MEDIA_LETRA : 1;
}

function costeDeSobrar(letra: string, vecina: string | undefined): number {
  return letra === 'h' || letra === vecina ? MEDIA_LETRA : 1;
}

export function distancia(a: string, b: string, tope: number): number {
  if (Math.abs(a.length - b.length) * MEDIA_LETRA > tope) {
    return tope + 1;
  }
  let anterior2: number[] = [];
  let anterior: number[] = [0];
  for (let j = 1; j <= b.length; j++) {
    anterior.push((anterior[j - 1] as number) + costeDeSobrar(b[j - 1] as string, b[j - 2]));
  }
  for (let i = 1; i <= a.length; i++) {
    const fila = [(anterior[0] as number) + costeDeSobrar(a[i - 1] as string, a[i - 2])];
    for (let j = 1; j <= b.length; j++) {
      fila.push(celda({ a, b, i, j }, { anterior2, anterior, fila }));
    }
    if (Math.min(...fila) > tope) {
      return tope + 1;
    }
    anterior2 = anterior;
    anterior = fila;
  }
  return anterior[b.length] as number;
}

interface Posicion {
  a: string;
  b: string;
  i: number;
  j: number;
}

interface Filas {
  anterior2: readonly number[];
  anterior: readonly number[];
  fila: readonly number[];
}

function celda({ a, b, i, j }: Posicion, { anterior2, anterior, fila }: Filas): number {
  const letra = a[i - 1] as string;
  const otra = b[j - 1] as string;
  const valor = Math.min(
    (anterior[j] as number) + costeDeSobrar(letra, a[i - 2] === letra ? letra : otra),
    (fila[j - 1] as number) + costeDeSobrar(otra, b[j - 2] === otra ? otra : letra),
    (anterior[j - 1] as number) + costeDeCambiar(letra, otra),
  );
  const traspuestas = i > 1 && j > 1 && letra === b[j - 2] && a[i - 2] === otra;
  return traspuestas ? Math.min(valor, (anterior2[j - 2] as number) + 1) : valor;
}

export function corregir(indice: Indice, palabra: string): string | null {
  if (palabra.length < MIN_LETRAS) {
    return null;
  }
  const tope = palabra.length >= LETRAS_PARA_DOS ? 2 : 1;
  let mejor: Parecida | null = null;
  for (const candidata of porInicial(indice).get(palabra[0] as string) ?? []) {
    const parecida = comoParecida(indice, palabra, candidata, Math.min(tope, mejor?.distancia ?? tope));
    if (parecida && (!mejor || mejorQue(parecida, mejor))) {
      mejor = parecida;
    }
  }
  return mejor?.palabra ?? null;
}

interface Parecida {
  palabra: string;
  distancia: number;
  frecuencia: number;
}

function comoParecida(indice: Indice, palabra: string, candidata: string, tope: number): Parecida | null {
  if (candidata.length < MIN_LETRAS - 1) {
    return null;
  }
  const d = distancia(palabra, candidata, tope);
  return d > tope
    ? null
    : { palabra: candidata, distancia: d, frecuencia: indice.apariciones.get(candidata)?.length ?? 0 };
}

function mejorQue(una: Parecida, otra: Parecida): boolean {
  return una.distancia < otra.distancia || (una.distancia === otra.distancia && una.frecuencia > otra.frecuencia);
}
