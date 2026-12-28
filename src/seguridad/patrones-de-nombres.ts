import type { SinMayusculas } from '../comun/sin-distinguir-mayusculas.ts';

const LETRA = "[\\p{L}'’·-]";
const MAYUSCULA = '\\p{Lu}';
const MINUSCULA = '\\p{Ll}';
const FIN_DE_PALABRA = '(?!\\p{L})';
const PALABRA_PROPIA = `${MAYUSCULA}(?:${MINUSCULA}|['’])${LETRA}*`;
const APELLIDOS = `(?:\\s+${PALABRA_PROPIA}){0,3}`;
const NO_SON_NOMBRE: readonly string[] = [
  ...['a', 'al', 'la', 'el', 'los', 'las', 'lo', 'le', 'les', 'de', 'del', 'que', 'así', 'asi', 'por', 'para'],
  ...['y', 'e', 'o', 'u', 'un', 'una', 'con', 'en', 'se', 'me', 'te', 'nos'],
];
function noNombre(sinMayusculas: SinMayusculas): string {
  return `(?!${sinMayusculas(NO_SON_NOMBRE.join('|'))}${FIN_DE_PALABRA})`;
}
const PRESENTACIONES = [
  'me\\s*(?:ll|y|i)amo\\s+',
  'mi\\s+nombre\\s+es\\s+',
  'mi\\s+nombre\\s*[:,]\\s*',
  '(?:el\\s+meu|mi)\\s+nom\\s+[eé]s\\s+',
  '(?:el\\s+meu|mi)\\s+nom\\s*[:,]\\s*',
  'em\\s+dic\\s+',
  'my\\s+name\\s+is\\s+',
].join('|');
const APODOS = ['me\\s+llaman\\s+', 'me\\s+dicen\\s+', 'em\\s+diuen\\s+'].join('|');
const ARTICULO = "(?:la\\s+|el\\s+|l['’])";
const ARTICULO_PERSONAL = "(?:en\\s+|na\\s+|n['’])";
const ARTICULO_DE_NOMBRE = `(?:${ARTICULO}|${ARTICULO_PERSONAL})`;
const SOY = '(?:soy|(?:jo\\s+)?s[oóò]c)\\s+';
const SOY_CON_ARTICULO = `${SOY}${ARTICULO_DE_NOMBRE}`;
const TERMINACIONES_DE_OFICIO: readonly string[] = [
  ...['ero', 'era', 'ista', 'or', 'ora', 'ante', 'anta', 'ente', 'enta', 'ico', 'ica', 'ario', 'aria', 'ado', 'ada'],
  ...['ivo', 'iva', 'ble', 'efe', 'efa', 'er', 'at', 'ari', 'ària', 'iu', 'ic', 'ent', 'ant'],
];
const NO_OFICIO = `(?!${MAYUSCULA}${LETRA}*(?:${TERMINACIONES_DE_OFICIO.join('|')})${FIN_DE_PALABRA})`;
export const ACABA_COMO_UN_OFICIO: RegExp = new RegExp(`(?:${TERMINACIONES_DE_OFICIO.join('|')})$`);
function finDePresentacion(sinMayusculas: SinMayusculas): string {
  return `(?=[^\\S\\n]*(?:[,.;:!?)\\n]|$)|\\s+${sinMayusculas('y|e|i')}${FIN_DE_PALABRA})`;
}
const APODO_O_SOY = `(?:${APODOS})${ARTICULO}?|${SOY_CON_ARTICULO}`;
interface PatronDeNombre {
  patron: RegExp;
  tratamiento: boolean;
}

export function patronesDeNombres(sinMayusculas: SinMayusculas): PatronDeNombre[] {
  return [
    {
      patron: new RegExp(
        `\\b(${sinMayusculas(PRESENTACIONES)})${noNombre(sinMayusculas)}(${LETRA}+${APELLIDOS})`,
        'gu',
      ),
      tratamiento: false,
    },
    {
      patron: new RegExp(
        `\\b(${sinMayusculas(`(?:${PRESENTACIONES})${ARTICULO_DE_NOMBRE}`)})${NO_OFICIO}(${PALABRA_PROPIA}${APELLIDOS})`,
        'gu',
      ),
      tratamiento: false,
    },
    {
      patron: new RegExp(
        `\\b(${sinMayusculas(APODO_O_SOY)})${NO_OFICIO}(${PALABRA_PROPIA}${APELLIDOS})${finDePresentacion(sinMayusculas)}`,
        'gu',
      ),
      tratamiento: false,
    },
    {
      patron: new RegExp(
        `\\b((?:Sr|Sra|Srta|Sres|Dr|Dra|Dña|Don|Doña)\\.?\\s+)(${MAYUSCULA}${LETRA}+(?:\\s+${MAYUSCULA}${LETRA}+){0,2})`,
        'gu',
      ),
      tratamiento: true,
    },
  ];
}
export function expresionDePresentacion(sinMayusculas: SinMayusculas): RegExp {
  return new RegExp(
    `\\b(?:(?<inequivoca>${sinMayusculas(PRESENTACIONES)})|${sinMayusculas(SOY)}|(?<apodo>${sinMayusculas(APODOS)}))` +
      `(?:(?<personal>${sinMayusculas(ARTICULO_PERSONAL)})|(?<comun>${sinMayusculas(ARTICULO)}))?`,
    'gu',
  );
}
