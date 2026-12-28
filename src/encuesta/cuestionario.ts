export const CUESTIONARIO = 'faro-piloto-3';
export const TIPOS_DE_CODIGO = ['participante', 'profesional'] as const;
export type TipoDeCodigo = (typeof TIPOS_DE_CODIGO)[number];

export const ESCALA = ['1', '2', '3', '4', '5'] as const;
export const FILTRO = 'informe';
export const SIN_VER = 'sin_ver';
const VISTO = 'visto';

export const PREGUNTAS = Object.freeze({
  participante: Object.freeze({
    [FILTRO]: [VISTO, SIN_VER],
    ocupacion: ['si', 'en_parte', 'no'],
    comprension: ESCALA,
    confianza: ESCALA,
    formacion: [...ESCALA, SIN_VER],
    inscripcion: ['ya', 'pronto', 'no_se', 'no', 'ninguno'],
    facilidad: ESCALA,
    dificultad: ['entrar', 'describir_trabajo', 'elegir_tareas', 'entender_informe', 'encontrar_formacion', 'nada'],
    acompanamiento: ['por_mi_cuenta', 'orientacion', 'otra_persona'],
    recomendacion: ['si', 'quiza', 'no'],
  }),
  profesional: Object.freeze({
    ayudaOrientacion: ESCALA,
    explicarCambio: ESCALA,
    encajeFormacion: ESCALA,
    fiabilidad: ESCALA,
    mejora: ['explicacion_informe', 'ocupacion', 'datos_fuentes', 'formacion', 'uso_sesion', 'accesibilidad', 'nada'],
  }),
} as const satisfies Record<TipoDeCodigo, Record<string, readonly string[]>>);

export interface Condicion {
  readonly pregunta: string;
  readonly valores: readonly string[];
}
const SI_VIO_EL_INFORME: Condicion = Object.freeze({ pregunta: FILTRO, valores: [VISTO] });
export const CONDICIONES: { readonly [T in TipoDeCodigo]: Readonly<Record<string, Condicion>> } = Object.freeze({
  participante: Object.freeze({
    ocupacion: SI_VIO_EL_INFORME,
    comprension: SI_VIO_EL_INFORME,
    confianza: SI_VIO_EL_INFORME,
    formacion: SI_VIO_EL_INFORME,
    inscripcion: Object.freeze({ pregunta: 'formacion', valores: ESCALA }),
  }),
  profesional: Object.freeze({}),
});
export function condicionDe(tipo: TipoDeCodigo, pregunta: string): Condicion | null {
  return Object.hasOwn(CONDICIONES[tipo], pregunta) ? (CONDICIONES[tipo][pregunta] ?? null) : null;
}

const OBJETIVO_PORCENTAJE = 90;
const OBJETIVO_MEDIA = 4;
const BASTANTE_O_MUCHO: readonly string[] = ['4', '5'];

type DefinicionMeta =
  | { readonly criterio: 'proporcion'; readonly favorables: readonly string[]; readonly fuera: readonly string[] }
  | { readonly criterio: 'media' };
const METAS: { readonly [T in TipoDeCodigo]: Partial<Record<keyof (typeof PREGUNTAS)[T], DefinicionMeta>> } = {
  participante: {
    ocupacion: { criterio: 'proporcion', favorables: ['si'], fuera: [] },
    comprension: { criterio: 'proporcion', favorables: BASTANTE_O_MUCHO, fuera: [] },
    formacion: { criterio: 'proporcion', favorables: BASTANTE_O_MUCHO, fuera: [SIN_VER] },
  },
  profesional: {
    ayudaOrientacion: { criterio: 'media' },
  },
};

export interface EscalaPregunta {
  readonly respuestas: number;
  readonly suma: number;
}
export type MetaPregunta =
  | {
      readonly criterio: 'proporcion';
      readonly favorables: number;
      readonly base: number;
      readonly fueraDeLaBase: number;
      readonly objetivo: number;
    }
  | { readonly criterio: 'media'; readonly objetivo: number };
export interface ResumenPregunta {
  readonly escala: EscalaPregunta | null;
  readonly meta: MetaPregunta | null;
}

export function esPuntoDeEscala(valor: string): boolean {
  return (ESCALA as readonly string[]).includes(valor);
}
function sumaDe(valores: Readonly<Record<string, number>>, elegidos: readonly string[]): number {
  return elegidos.reduce((suma, valor) => suma + (valores[valor] ?? 0), 0);
}
function escalaDe(admitidos: readonly string[], valores: Readonly<Record<string, number>>): EscalaPregunta | null {
  if (!ESCALA.every((punto) => admitidos.includes(punto))) {
    return null;
  }
  return {
    respuestas: sumaDe(valores, ESCALA),
    suma: ESCALA.reduce((suma, punto) => suma + Number(punto) * (valores[punto] ?? 0), 0),
  };
}
function metaDe(
  definicion: DefinicionMeta | undefined,
  valores: Readonly<Record<string, number>>,
): MetaPregunta | null {
  if (definicion === undefined) {
    return null;
  }
  if (definicion.criterio === 'media') {
    return { criterio: 'media', objetivo: OBJETIVO_MEDIA };
  }
  const respondidas = sumaDe(valores, Object.keys(valores));
  const fueraDeLaBase = sumaDe(valores, definicion.fuera);
  return {
    criterio: 'proporcion',
    favorables: sumaDe(valores, definicion.favorables),
    base: respondidas - fueraDeLaBase,
    fueraDeLaBase,
    objetivo: OBJETIVO_PORCENTAJE,
  };
}
export function resumenDe(
  tipo: TipoDeCodigo,
  pregunta: string,
  valores: Readonly<Record<string, number>>,
): ResumenPregunta {
  const admitidos: readonly string[] = (PREGUNTAS[tipo] as Readonly<Record<string, readonly string[]>>)[pregunta] ?? [];
  const metas: Readonly<Record<string, DefinicionMeta | undefined>> = METAS[tipo];
  return { escala: escalaDe(admitidos, valores), meta: metaDe(metas[pregunta], valores) };
}
