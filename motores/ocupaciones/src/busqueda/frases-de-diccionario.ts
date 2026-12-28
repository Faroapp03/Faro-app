import vocabulario from './vocabulario-calle.json' with { type: 'json' };

const SIN_LETRA_ANTES = '(?<!\\p{L})';
const SIN_LETRA_DESPUES = '(?!\\p{L})';

const FRASES: readonly { readonly expresion: string; readonly forma: string; readonly fuente: string }[] = [
  {
    expresion: 'bienes\\s+ra[ií]ces',
    forma: 'inmobiliario',
    fuente: 'DLE (RAE), «bienes raíces»: bienes inmuebles; ESCO nombra el oficio «agente inmobiliario» (3334).',
  },
  {
    expresion: 'gente\\s+mayor',
    forma: 'personas mayores',
    fuente:
      'DLE (RAE), «mayor»: dicho de una persona, de edad avanzada. ESCO nombra a este colectivo «personas mayores» ' +
      '(«director de residencia de personas mayores», 1343).',
  },
  {
    expresion: 'con\\s+mayores',
    forma: 'con personas mayores',
    fuente: 'DLE (RAE), «mayor»: dicho de una persona, de edad avanzada. ESCO dice «personas mayores».',
  },
  {
    expresion: 'gent\\s+gran',
    forma: 'persones grans',
    fuente: "DIEC (IEC), «gran»: dit d'una persona, d'edat avançada. ESCO en catalán dice «persones grans».",
  },
];

function patronDe(texto: string): string {
  return texto
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+')
    .replace(/['’]/g, "['’]");
}

const DE_LA_CALLE = vocabulario.expresiones.map(({ expresion, forma, fuente }) => ({
  expresion: patronDe(expresion),
  forma,
  fuente,
}));

const PATRONES = [...FRASES, ...DE_LA_CALLE].map(({ expresion, forma }) => ({
  patron: new RegExp(`${SIN_LETRA_ANTES}${expresion}${SIN_LETRA_DESPUES}`, 'giu'),
  forma,
}));

export function conFrasesDeDiccionario(texto: string): string {
  return PATRONES.reduce((resto, { patron, forma }) => resto.replace(patron, forma), texto);
}
