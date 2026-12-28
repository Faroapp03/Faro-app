import type { EsquemaDe } from '../comun/esquema.ts';
import { IDIOMAS, type Idioma } from '../comun/idioma.ts';
import { MAX_FRASE } from '../comun/limites-frases.ts';
import { MAX_OCUPACION_PERSONA, MAX_TAREAS_INFORME } from '../comun/protocolo-web.ts';
import type { Entrada, TareaEntrada, Tiempo } from '../dominio/tipos-entrada.ts';
import { MAX_RELATO, MAX_TAREA, MIN_TAREA } from '../seguridad/limites.ts';

function valoresDe<T extends string>(): <const L extends readonly T[]>(
  valores: L & ([Exclude<T, L[number]>] extends [never] ? unknown : { faltan: Exclude<T, L[number]> }),
) => L {
  return (valores) => valores;
}

const TIEMPOS = valoresDe<Tiempo>()(['mucho', 'algo', 'poco']);
const BASES = valoresDe<BaseDeLaEstimacion>()(['ocupacion', 'subgrupo', 'oit']);
const ORIGENES_ADMITIDOS = ['faro', 'faro-sin-validar'] as const satisfies readonly OrigenDeEstimacion[];
const RELACIONES_ADMITIDAS = ['propia'] as const satisfies readonly RelacionConLaOficial[];

export const PATRON_OCUPACION_ESCO = '^\\d{4}(\\.\\d{1,3}){1,4}$';

const OCUPACION_ESCO = { type: 'string', pattern: PATRON_OCUPACION_ESCO };
const GRUPO_ISCO = { type: 'string', pattern: '^\\d{4}$' };
const TAREA_OIT = { type: 'string', pattern: '^\\d{4}-\\d{1,2}$' };
const TEXTO_TAREA = { type: 'string', minLength: MIN_TAREA, maxLength: MAX_TAREA };
const FRASE = { type: 'string', minLength: 1, maxLength: MAX_FRASE };
const NOTA = { type: 'number', minimum: 0, maximum: 1 };

type OrigenDeEstimacion = NonNullable<TareaEntrada['estimacion']>['origen'];
type BaseDeLaEstimacion = NonNullable<NonNullable<TareaEntrada['estimacion']>['referencias']>;
type RelacionConLaOficial = NonNullable<TareaEntrada['referencia']>['relacion'];

export { MAX_TAREAS_INFORME } from '../comun/protocolo-web.ts';

const MAX_FIRMA_CARACTERES = 80;
const FIRMA = { type: 'string', maxLength: MAX_FIRMA_CARACTERES };
const MAX_ID_TAREA_CARACTERES = 40;
const FECHA_DEL_INFORME = '^20\\d{2}-\\d{2}-\\d{2}$';
const IDIOMA = { type: 'string', enum: [...IDIOMAS] };

const ESTIMACION_FIRMADA = {
  type: 'object',
  additionalProperties: false,
  required: ['valor', 'margen', 'origen', 'firma'],
  properties: {
    valor: NOTA,
    margen: { type: 'array', minItems: 2, maxItems: 2, items: NOTA },
    origen: { type: 'string', enum: [...ORIGENES_ADMITIDOS] },
    referencias: { type: 'string', enum: [...BASES] },
    incierta: { type: 'boolean' },
    referenciaCercana: TAREA_OIT,
    iaPodria: FRASE,
    loTuyo: FRASE,
    firma: FIRMA,
  },
};

export const ESQUEMA_INFORME: EsquemaDe<Entrada & { idioma?: Idioma }> = {
  type: 'object',
  additionalProperties: false,
  required: ['tareas', 'fecha'],
  properties: {
    ocupacionEsco: OCUPACION_ESCO,
    isco08: GRUPO_ISCO,
    isco08Secundario: GRUPO_ISCO,
    ocupacionPersona: { type: 'string', minLength: 1, maxLength: MAX_OCUPACION_PERSONA },
    grupoPropuestoPorIa: { type: 'boolean' },
    sinIa: { type: 'boolean' },
    idioma: IDIOMA,
    fecha: { type: 'string', pattern: FECHA_DEL_INFORME },
    tareas: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_TAREAS_INFORME,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'texto', 'tiempo'],
        properties: {
          id: { type: 'string', pattern: `^[A-Za-z0-9_-]{1,${MAX_ID_TAREA_CARACTERES}}$` },
          texto: TEXTO_TAREA,
          tiempo: { type: 'string', enum: [...TIEMPOS] },
          referencia: {
            type: 'object',
            additionalProperties: false,
            required: ['tareaOit', 'relacion'],
            properties: { tareaOit: TAREA_OIT, relacion: { type: 'string', enum: [...RELACIONES_ADMITIDAS] } },
          },
          estimacion: ESTIMACION_FIRMADA,
        },
      },
    },
  },
};

export const ESQUEMA_CLASIFICAR: EsquemaDe<{ texto: string; idioma?: Idioma }> = {
  type: 'object',
  additionalProperties: false,
  required: ['texto'],
  properties: { texto: { type: 'string', maxLength: MAX_RELATO }, idioma: IDIOMA },
};
