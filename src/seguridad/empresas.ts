import { segunLaLista } from '../comun/nombres-propios.ts';
import { type SinMayusculas, sinDistinguirMayusculas } from '../comun/sin-distinguir-mayusculas.ts';
import type { Limpieza } from './limpieza.ts';

const MARCA = '[empresa]';

const NO_SON_DE_LA_EMPRESA = [
  ...['a', 'al', 'ante', 'con', 'contra', 'de', 'del', 'desde', 'durante', 'e', 'el', 'en', 'entre', 'hacia', 'hasta'],
  ...['la', 'las', 'le', 'les', 'lo', 'los', 'me', 'mi', 'mis', 'o', 'para', 'pero', 'por', 'que', 'se', 'si', 'sin'],
  ...['sobre', 'su', 'sus', 'tu', 'tus', 'u', 'un', 'una', 'y', 'ya', 'yo', 'amb', 'als', 'dels', 'els', 'i', 'jo'],
  ...['per', 'pel', 'pels', 'sense', 'soy', 'sóc', 'soc', 'estoy', 'estic', 'trabajo', 'treballo', 'es', 'és'],
].join('|');
function palabra(sinMayusculas: SinMayusculas): string {
  return `(?!${sinMayusculas(NO_SON_DE_LA_EMPRESA)}(?![\\p{L}\\d]))(?:\\p{Lu}[\\p{L}\\d'’·&]*|\\d+\\p{L}[\\p{L}\\d]*)(?![\\p{L}\\d])`;
}
const UNION = "(?:\\s+(?:de(?:\\s+(?:la|las|los|les))?|del|dels|y|e|i)\\s+|\\s*&\\s*|\\s*-\\s*|\\s+(?:d|l)['’]|\\s+)";
function nombreDeEmpresa(sinMayusculas: SinMayusculas): string {
  return `${palabra(sinMayusculas)}(?:${UNION}${palabra(sinMayusculas)}){0,5}`;
}
const FORMA_JURIDICA = [
  ...['S\\.\\s?A\\.(?:\\s?U\\.)?', 'S\\.\\s?L\\.(?:\\s?[UL]\\.)?', 'S\\.\\s?Coop\\.?', 'S\\.\\s?C\\.\\s?C\\.\\s?L\\.'],
  ...['S\\.\\s?C\\.\\s?P\\.', 'C\\.\\s?B\\.', 'S\\.[AL]', 'SAU', 'SLU', 'SLL', 'SCCL', 'SCP', 'SA', 'SL', 'CB'],
].join('|');
const CON_FORMA_JURIDICA = `(?:,\\s*|\\s+)(?:${FORMA_JURIDICA})(?![\\p{L}\\d])`;
function expresionConForma(sinMayusculas: SinMayusculas): RegExp {
  return new RegExp(`(?<![\\p{L}\\d])${nombreDeEmpresa(sinMayusculas)}${CON_FORMA_JURIDICA}`, 'gu');
}

const EMPRESA = [
  ...['empresa', 'compañía', 'compania', 'companyia', 'cooperativa', 'sociedad', 'societat', 'firma', 'contrata'],
  ...['subcontrata', 'gestoría', 'gestoria', 'asesoría', 'assessoria', 'consultora', 'constructora', 'multinacional'],
  ...['franquicia', 'franquícia', 'agencia', 'agència'],
].join('|');
function antesDelNombre(sinMayusculas: SinMayusculas): string {
  return `(?<!\\p{L})${sinMayusculas(
    "(?:(?:la|una|mi|tu|su|nuestra|esta|esa|otra|aquella|meva|teva|seva|nostra|aquesta)\\s+|l['’])" +
      `(?:${EMPRESA})(?:\\s+(?:que\\s+)?(?:se\\s+llama|es\\s+diu)|\\s+(?:llamada|anomenada))?`,
  )}\\s*[:,]?\\s*["“«']?`;
}
function expresionPresentada(sinMayusculas: SinMayusculas): RegExp {
  return new RegExp(
    `(${antesDelNombre(sinMayusculas)})(${nombreDeEmpresa(sinMayusculas)}(?:${CON_FORMA_JURIDICA})?)`,
    'gu',
  );
}

export interface ExpresionesDeEmpresa {
  readonly presentada: RegExp;
  readonly conForma: RegExp;
}

export function expresionesDeEmpresa(sinMayusculas: SinMayusculas): ExpresionesDeEmpresa {
  return { presentada: expresionPresentada(sinMayusculas), conForma: expresionConForma(sinMayusculas) };
}
const { presentada: EMPRESA_PRESENTADA, conForma: EMPRESA_CON_FORMA } = expresionesDeEmpresa(sinDistinguirMayusculas);

const TIENE_MINUSCULAS = /\p{Ll}/u;
const VARIAS_PALABRAS = /\s/;
const SIGUE_OTRA_FRASE = /^(?:$|\s+\p{Lu}\p{Ll})/u;

function esNombreDeEmpresa(nombre: string): boolean {
  return VARIAS_PALABRAS.test(nombre.trim()) || !segunLaLista(nombre).noEsNombre;
}

function marcaPara(nombre: string, texto: string, fin: number): string {
  return nombre.endsWith('.') && SIGUE_OTRA_FRASE.test(texto.slice(fin)) ? `${MARCA}.` : MARCA;
}

function cambiarCadaUna(
  texto: string,
  patron: RegExp,
  cambio: (encontrado: RegExpExecArray, fin: number) => string | null,
): Limpieza {
  let resultado = '';
  let hecho = 0;
  let eliminados = 0;
  for (const encontrado of texto.matchAll(patron)) {
    const fin = encontrado.index + encontrado[0].length;
    const sustituto = cambio(encontrado, fin);
    if (sustituto === null) {
      continue;
    }
    resultado += texto.slice(hecho, encontrado.index) + sustituto;
    hecho = fin;
    eliminados += 1;
  }
  return { texto: resultado + texto.slice(hecho), eliminados };
}

export function quitarEmpresas(texto: string): Limpieza {
  const presentadas = cambiarCadaUna(texto, EMPRESA_PRESENTADA, (encontrado, fin) => {
    const antes = encontrado[1] as string;
    const nombre = encontrado[2] as string;
    return TIENE_MINUSCULAS.test(antes) && esNombreDeEmpresa(nombre) ? antes + marcaPara(nombre, texto, fin) : null;
  });
  const conForma = cambiarCadaUna(presentadas.texto, EMPRESA_CON_FORMA, ([nombre], fin) =>
    marcaPara(nombre, presentadas.texto, fin),
  );
  return { texto: conForma.texto, eliminados: presentadas.eliminados + conForma.eliminados };
}
