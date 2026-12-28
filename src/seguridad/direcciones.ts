import { type SinMayusculas, sinDistinguirMayusculas } from '../comun/sin-distinguir-mayusculas.ts';
import type { Limpieza } from './limpieza.ts';

const MARCA = '[dirección eliminada]';

const TIPO_DE_VIA = [
  ...[
    'gran\\s+v[ií]a',
    'calle',
    'c/',
    'carrer',
    'avenida',
    'avda\\.?',
    'av\\.',
    'avinguda',
    'plaza',
    'pza\\.',
    'plaça',
    'pl\\.',
  ],
  ...['paseo', 'passeig', 'pg\\.', 'p[º°]', 'camino', 'camí', 'carretera', 'ctra\\.', 'ronda', 'rda\\.', 'rambla'],
  ...['travesía', 'travessera', 'travessia', 'vía', 'via', 'pasaje', 'passatge', 'ptge\\.', 'glorieta'],
  ...['urbanización', 'urbanització', 'urb\\.', 'polígono', 'polígon'],
].join('|');
const FIN_DEL_TIPO_DE_VIA = '(?:(?<=[./º°])|(?!\\p{L}))';
const UNION = "(?:(?:de(?:\\s+(?:la|las|los|les))?|del|dels|y|i)\\s+|d['’]|l['’])";
const PALABRA_CON_MAYUSCULA = "\\p{Lu}[\\p{L}'’·-]*";
const PALABRA_DE_VIA = `(?:\\p{Lu}\\p{Ll}{0,3}\\.(?=\\s+\\p{Lu})|${PALABRA_CON_MAYUSCULA})`;
const NOMBRE_DE_VIA =
  `${UNION}?(?:${PALABRA_DE_VIA}|\\d{1,2}\\s+de\\s+${PALABRA_DE_VIA})` +
  `(?:\\s+${UNION}?(?:${PALABRA_DE_VIA}|\\d{1,2}\\s+de\\s+${PALABRA_DE_VIA})){0,5}`;
const NUMERO =
  '(?:n[º°o]\\.?\\s*|núm\\.?\\s*|número\\s+)?\\d{1,4}(?:\\s?(?:-|bis)\\s?\\d{0,4})?(?:\\s?[A-Za-z](?!\\p{L}))?';
const PARTES_DEL_PISO = [
  ...['\\d{1,2}\\s?[º°ªoa]', '\\d{1,2}(?:r|n|t|è|er)', 'bajos?', 'baixos', 'pral\\.?', 'principal', 'entresuelo'],
  ...[
    'entresòl',
    'ático',
    'àtic',
    'esc(?:alera)?\\.?\\s*[A-Z\\d]',
    '(?:puerta|porta)\\s+\\w{1,3}',
    '(?:piso|planta)\\s+\\d{1,2}',
  ],
].join('|');
const PISO = `(?:,?\\s*(?:${PARTES_DEL_PISO})(?!\\p{L})(?:\\s?[A-Z](?!\\p{L}))?){0,3}`;
const POBLACION = `\\s+${PALABRA_CON_MAYUSCULA}(?:\\s+${UNION}?${PALABRA_CON_MAYUSCULA}){0,3}`;
const CODIGO_POSTAL = `(?:,?\\s*(?:C\\.?\\s?P\\.?\\s*)?(?:0[1-9]|[1-4]\\d|5[0-2])\\d{3}(?!\\d)(?:${POBLACION})?)?`;
function finDeDireccion(sinMayusculas: SinMayusculas): string {
  return `(?=[^\\S\\n]*(?:$|[,.;:)!?\\n]|${sinMayusculas('y|e|i|en|de|del|a')}(?!\\p{L})))`;
}

export function expresionDeDireccion(sinMayusculas: SinMayusculas): RegExp {
  return new RegExp(
    `(?<!\\p{L})${sinMayusculas(TIPO_DE_VIA)}${FIN_DEL_TIPO_DE_VIA}\\s*${NOMBRE_DE_VIA},?\\s*${NUMERO}${PISO}` +
      CODIGO_POSTAL +
      finDeDireccion(sinMayusculas),
    'gu',
  );
}
const DIRECCION = expresionDeDireccion(sinDistinguirMayusculas);
const CODIGO_POSTAL_ANUNCIADO =
  /(?<!\p{L})(?:C\.?\s?P\.?|(?:c[oó]digo|codi)\s+postal)(?:\s+(?:es|és))?\s*:?\s*\d{5}(?!\d)/giu;

export function quitarDirecciones(texto: string): Limpieza {
  let eliminados = 0;
  const marcar = (): string => {
    eliminados += 1;
    return MARCA;
  };
  const limpio = texto.replace(DIRECCION, marcar).replace(CODIGO_POSTAL_ANUNCIADO, marcar);
  return { texto: limpio, eliminados };
}
