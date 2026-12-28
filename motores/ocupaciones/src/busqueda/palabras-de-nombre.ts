import { CON_MAYUSCULA_INICIAL, segunLaLista } from '../../../../src/comun/nombres-propios.ts';
import { normalizar } from '../../../../src/comun/texto.ts';

const FIN_DE_FRASE = /([.!?¡¿:\n])\s+/;
const PALABRA = /\p{L}+/gu;
const SEGUIDA_DE_COMA = /^\s*,/;
const SOLO_ESPACIO = /^[^\S\n]+$/;

interface PalabrasDeNombre {
  probables: Set<string>;
  sinValor: Set<string>;
}

interface PalabraDeLaFrase {
  texto: string;
  sigue: string;
}

interface Anterior {
  pegada: boolean;
  propiaSinLista: boolean;
  sinValor: boolean;
}

function palabrasDeLaFrase(frase: string): PalabraDeLaFrase[] {
  const encontradas = [...frase.matchAll(PALABRA)];
  return encontradas.map((encontrada, i) => {
    const fin = encontrada.index + encontrada[0].length;
    return { texto: encontrada[0], sigue: frase.slice(fin, encontradas[i + 1]?.index ?? frase.length) };
  });
}

function dondeVaUnNombre(palabra: PalabraDeLaFrase, posicion: number): boolean {
  return CON_MAYUSCULA_INICIAL.test(palabra.texto) && (posicion > 0 || SEGUIDA_DE_COMA.test(palabra.sigue));
}

function sinValorSegunLaLista(palabra: PalabraDeLaFrase, anterior: Anterior | null): boolean {
  if (anterior?.pegada && anterior.propiaSinLista) {
    return false;
  }
  const { dePila, apellido, oficio } = segunLaLista(palabra.texto);
  if (dePila) {
    return !oficio || SEGUIDA_DE_COMA.test(palabra.sigue);
  }
  return apellido && anterior?.pegada === true && anterior.sinValor;
}

function comoAnterior(palabra: PalabraDeLaFrase, sinValor: boolean): Anterior {
  const { dePila, apellido } = segunLaLista(palabra.texto);
  const propiaSinLista = CON_MAYUSCULA_INICIAL.test(palabra.texto) && !dePila && !apellido;
  return { pegada: SOLO_ESPACIO.test(palabra.sigue), propiaSinLista, sinValor };
}

function anotarFrase(frase: string, palabras: PalabrasDeNombre): void {
  let anterior: Anterior | null = null;
  for (const [posicion, palabra] of palabrasDeLaFrase(frase).entries()) {
    const nombre = dondeVaUnNombre(palabra, posicion);
    const sinValor = nombre && sinValorSegunLaLista(palabra, anterior);
    if (nombre) {
      palabras.probables.add(normalizar(palabra.texto));
    }
    if (sinValor) {
      palabras.sinValor.add(normalizar(palabra.texto));
    }
    anterior = comoAnterior(palabra, sinValor);
  }
}

function frases(texto: string): string[] {
  const trozos = texto.split(FIN_DE_FRASE);
  const resultado: string[] = [];
  for (let i = 0; i < trozos.length; i += 2) {
    resultado.push(trozos[i] + (trozos[i + 1] ?? ''));
  }
  return resultado;
}

export function palabrasDeNombre(texto: string): PalabrasDeNombre {
  const palabras: PalabrasDeNombre = { probables: new Set(), sinValor: new Set() };
  for (const frase of frases(texto.normalize('NFC'))) {
    anotarFrase(frase.trim(), palabras);
  }
  return palabras;
}
