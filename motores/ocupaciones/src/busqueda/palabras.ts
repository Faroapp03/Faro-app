import { normalizar } from '../../../../src/comun/texto.ts';

const PALABRAS_VACIAS = new Set([
  ...['de', 'del', 'la', 'el', 'los', 'las', 'en', 'y', 'a', 'al', 'un', 'una', 'con', 'para', 'por', 'soy'],
  ...['trabajo', 'como', 'mi', 'me', 'o', 'e', 'u', 'sin', 'que', 'sobre', 'contra', 'entre', 'ante', 'bajo', 'tras'],
  ...['hasta', 'desde', 'segun', 'mediante', 'no', 'se', 'su', 'sus', 'lo', 'le', 'les', 'te', 'nos'],
  ...['i', 'l', 'd', 'n', 's', 'els', 'dels', 'als', 'amb', 'per', 'pel', 'pels', 'sense', 'fins', 'des', 'com'],
  ...['em', 'jo', 'soc', 'treballo', 'faig'],
]);

const MAX_LETRAS_SIN_RAIZ = 4;
const MARCA_PLURAL = '+s';
const FEMENINOS_IRREGULARES = new Map([
  ['jefa', 'jefe'],
  ['moza', 'mozo'],
  ['actriz', 'actor'],
  ['actrices', 'actores'],
  ['alcaldesa', 'alcalde'],
  ['alcaldesas', 'alcaldes'],
  ['choferesa', 'chofer'],
  ['choferesas', 'choferes'],
]);
export const MIN_LETRAS_PREFIJO = 4;
export const VALOR_DEL_PREFIJO = 0.5;
const TERMINACIONES_DERIVADAS = new Set([
  'ador',
  'edor',
  'idor',
  'dor',
  'or',
  'er',
  'ier',
  'ist',
  'i',
  'eri',
  'ari',
  'ad',
  'ant',
  'ent',
]);

function raiz(palabra: string): string {
  return palabra.length > MAX_LETRAS_SIN_RAIZ ? palabra.replace(/(as|os|es|a|o|e|s)$/, '') : palabra;
}

export function formaComun(palabra: string): string {
  return raiz(FEMENINOS_IRREGULARES.get(palabra) ?? palabra);
}

export function derivada(corta: string, larga: string): boolean {
  return TERMINACIONES_DERIVADAS.has(larga.slice(corta.length));
}

export function enFormaComun(palabras: ReadonlySet<string>): Set<string> {
  return new Set([...palabras].map(formaComun));
}

export function palabrasDe(texto: string): string[] {
  return normalizar(texto)
    .split(' ')
    .filter((palabra) => palabra && !PALABRAS_VACIAS.has(palabra));
}

export function sinPresentacion(texto: string): string {
  const palabras = normalizar(texto).split(' ');
  const primera = palabras.findIndex((palabra) => palabra && !PALABRAS_VACIAS.has(palabra));
  return primera < 0 ? '' : palabras.slice(primera).join(' ');
}

function sinGenero(palabra: string): string {
  return palabra.length > MAX_LETRAS_SIN_RAIZ && palabra.endsWith('s')
    ? `${formaComun(palabra)}${MARCA_PLURAL}`
    : formaComun(palabra);
}

export function fraseSinGenero(texto: string): string {
  return normalizar(texto)
    .split(' ')
    .map((palabra) => (PALABRAS_VACIAS.has(palabra) ? palabra : sinGenero(palabra)))
    .join(' ');
}

export function coincidencia(a: string, b: string, soloDerivadas: boolean): number {
  if (a === b) {
    return 1;
  }
  if (Math.min(a.length, b.length) < MIN_LETRAS_PREFIJO) {
    return 0;
  }
  const sigue = (corta: string, larga: string) => larga.startsWith(corta) && (!soloDerivadas || derivada(corta, larga));
  return sigue(a, b) || sigue(b, a) ? VALOR_DEL_PREFIJO : 0;
}
