import { cifra } from './cifras.js';
import { fechaLarga as fechaLargaComun, nombresDeLosMeses, partesDelDia } from './fechas.js';
import type { Idioma } from './idioma.ts';
import { lista } from './lista.js';

export { lista } from './lista.js';

const ESPACIO_ANTES_DEL_PORCENTAJE = '\u00a0';

export function numero(valor: number, decimales = 0): string {
  return cifra(valor, decimales);
}

export function porcentaje(valor: number, decimales = 1): string {
  return `${numero(valor, decimales)}${ESPACIO_ANTES_DEL_PORCENTAJE}%`;
}

export function frase(partes: readonly string[], idioma: Idioma = 'es'): string {
  const texto = lista(
    partes.map((parte) => parte.toLowerCase()),
    idioma,
  );
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function fechaConBarras(iso: string): string {
  return iso.split('-').reverse().join('/');
}

export function fechaLarga(iso: string, idioma: Idioma = 'es'): string {
  return fechaLargaComun(partesDelDia(iso), idioma);
}

export function mesEnIdioma(mes: string, idioma: Idioma): string {
  const posicion = nombresDeLosMeses('es').indexOf(mes.toLowerCase());
  if (idioma === 'es' || posicion < 0) {
    return mes;
  }
  return nombresDeLosMeses(idioma)[posicion] as string;
}
