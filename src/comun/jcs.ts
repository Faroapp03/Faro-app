import { esObjeto } from './json.ts';

export class TextoJcsInvalido extends TypeError {}

function textoCanonico(texto: string): string {
  if (!texto.isWellFormed()) {
    throw new TextoJcsInvalido('JCS no admite textos con sustitutos sueltos');
  }
  return JSON.stringify(texto);
}

function esObjetoPlano(valor: object): boolean {
  const prototipo: unknown = Object.getPrototypeOf(valor);
  return prototipo === Object.prototype || prototipo === null;
}

export function jsonCanonico(valor: unknown): string {
  if (typeof valor === 'string') {
    return textoCanonico(valor);
  }
  if (valor === null || typeof valor === 'boolean') {
    return JSON.stringify(valor);
  }
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) {
      throw new TypeError('JCS no admite números que no son finitos');
    }
    return JSON.stringify(valor);
  }
  if (Array.isArray(valor)) {
    const elementos = Array.from({ length: valor.length }, (_elemento, indice) => jsonCanonico(valor[indice] ?? null));
    return `[${elementos.join(',')}]`;
  }
  if (!esObjeto(valor)) {
    throw new TypeError(`JCS no admite valores de tipo ${typeof valor}`);
  }
  if (!esObjetoPlano(valor)) {
    throw new TypeError(`JCS solo admite objetos planos, no ${Object.prototype.toString.call(valor)}`);
  }
  const claves = Object.keys(valor)
    .filter((clave) => valor[clave] !== undefined)
    .sort();
  return `{${claves.map((clave) => `${textoCanonico(clave)}:${jsonCanonico(valor[clave])}`).join(',')}}`;
}
