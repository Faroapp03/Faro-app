// biome-ignore lint/suspicious/noControlCharactersInRegex: el intervalo empieza en U+0000 a propósito: todos se admiten.
const ADMITIDOS = /^[\u0000-\u017f\u2018\u2019]$/u;
const OTRAS_FORMAS: Readonly<Record<string, string>> = { s: 'ſ', k: 'K', å: 'Å', ß: 'ẞ' };
const ESCAPE = /\\[sSdDnrtfv0^$\\.*+?()[\]{}|/-]/uy;
const APERTURA_DE_GRUPO = /\(\?(?::|=|!|<=|<!|<[\p{L}\d_$]+>)/uy;
const ESPECIAL_EN_CLASE = /[\\\][^-]/u;
const VUELTAS = 2;
const SINTAXIS = /^[()|?*+.^$]$/;
const CUANTIFICADOR = /\{\d+(?:,\d*)?\}/y;

function trozoEn(fuente: string, posicion: number, patron: RegExp, que: string): string {
  patron.lastIndex = posicion;
  const encontrado = patron.exec(fuente);
  if (!encontrado) {
    throw new Error(`sinDistinguirMayusculas: ${que} sin traducción exacta en la posición ${posicion}.`);
  }
  return encontrado[0];
}

function anadirCambios(formas: Set<string>, forma: string): void {
  for (const cambio of [forma.toLowerCase(), forma.toUpperCase(), OTRAS_FORMAS[forma.toLowerCase()] ?? '']) {
    if ([...cambio].length === 1) {
      formas.add(cambio);
    }
  }
}

function formasDe(caracter: string): string[] {
  if (!ADMITIDOS.test(caracter)) {
    throw new Error(`sinDistinguirMayusculas: «${caracter}» está fuera de los caracteres comprobados.`);
  }
  const formas = new Set([caracter]);
  for (let vuelta = 0; vuelta < VUELTAS; vuelta++) {
    for (const forma of [...formas]) {
      anadirCambios(formas, forma);
    }
  }
  const igual = new RegExp(`^[${ESPECIAL_EN_CLASE.test(caracter) ? '\\' : ''}${caracter}]$`, 'iu');
  return [...formas].filter((forma) => igual.test(forma));
}

function traducirClase(fuente: string, posicion: number): { clase: string; fin: number } {
  if (fuente[posicion + 1] === '^') {
    throw new Error(`sinDistinguirMayusculas: clase negada en la posición ${posicion}.`);
  }
  let clase = '[';
  let i = posicion + 1;
  while (i < fuente.length && fuente[i] !== ']') {
    if (fuente[i] === '-') {
      throw new Error(`sinDistinguirMayusculas: rango en la posición ${i}.`);
    }
    const escapado = fuente[i] === '\\' ? trozoEn(fuente, i, ESCAPE, 'escape') : null;
    clase += escapado ?? formasDe(fuente[i] as string).join('');
    i += escapado?.length ?? 1;
  }
  if (i >= fuente.length) {
    throw new Error(`sinDistinguirMayusculas: clase sin cerrar en la posición ${posicion}.`);
  }
  return { clase: `${clase}]`, fin: i + 1 };
}

function traducirLetra(caracter: string): string {
  const formas = formasDe(caracter);
  return formas.length === 1 ? caracter : `[${formas.join('')}]`;
}

function copiadoEn(fuente: string, posicion: number): string | null {
  const caracter = fuente[posicion];
  if (caracter === '\\') {
    return trozoEn(fuente, posicion, ESCAPE, 'escape');
  }
  if (caracter === '(' && fuente[posicion + 1] === '?') {
    return trozoEn(fuente, posicion, APERTURA_DE_GRUPO, 'grupo');
  }
  if (caracter === '{') {
    return trozoEn(fuente, posicion, CUANTIFICADOR, 'llave');
  }
  return null;
}

function traducirTrozo(fuente: string, posicion: number): { clase: string; fin: number } {
  const caracter = fuente[posicion] as string;
  if (caracter === '[') {
    return traducirClase(fuente, posicion);
  }
  const copiado = copiadoEn(fuente, posicion);
  if (copiado !== null) {
    return { clase: copiado, fin: posicion + copiado.length };
  }
  return { clase: SINTAXIS.test(caracter) ? caracter : traducirLetra(caracter), fin: posicion + 1 };
}

export function sinDistinguirMayusculas(fuente: string): string {
  let resultado = '';
  for (let i = 0; i < fuente.length; ) {
    const { clase, fin } = traducirTrozo(fuente, i);
    resultado += clase;
    i = fin;
  }
  return `(?:${resultado})`;
}

export type SinMayusculas = (fuente: string) => string;
