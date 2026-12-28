import type { Idioma } from './idioma.ts';

const ALFABETICO: Readonly<Record<Idioma, Intl.Collator>> = Object.freeze({
  es: new Intl.Collator('es'),
  ca: new Intl.Collator('ca'),
});

export function compararTexto(a: string, b: string, idioma: Idioma): number {
  return ALFABETICO[idioma].compare(a, b);
}
