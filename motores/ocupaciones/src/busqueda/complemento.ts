import { esGenerica } from './genericas.ts';
import { formaComun, palabrasDe } from './palabras.ts';
import { normalizar } from '../../../../src/comun/texto.ts';

const ABREN_COMPLEMENTO = new Set(['de', 'del', 'd']);

export function inicioDelComplemento(texto: string): number {
  let nucleo = false;
  let contadas = 0;
  for (const palabra of normalizar(texto).split(' ')) {
    if (nucleo && ABREN_COMPLEMENTO.has(palabra)) {
      return contadas;
    }
    if (palabrasDe(palabra).length) {
      contadas += 1;
      nucleo ||= !esGenerica(formaComun(palabra));
    }
  }
  return contadas;
}
