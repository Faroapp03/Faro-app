import { type CodigoErrorDeProcesamiento, ErrorDeProcesamiento } from '../comun/error-de-procesamiento.ts';
import { ESTADO_HTTP } from '../comun/estados-http.ts';
import { RAIZ_DE_LOS_PROBLEMAS } from '../comun/protocolo-web.ts';
import { RelojAtrasado } from '../comun/reloj-atrasado.ts';
import { MS_POR_SEGUNDO } from '../comun/tiempo.ts';
import { EntradaInvalida } from '../dominio/errores.ts';
import { VENTANA_LIMITADOR_MS } from '../seguridad/limitador.ts';
import { CONTENIDO_NO_ADMITIDO } from '../seguridad/moderacion.ts';
import { PROBLEMAS as PROBLEMAS_DEL_CONTRATO } from './problemas.ts';

export const TIPO_JSON = 'application/json';
export { RAIZ_DE_LOS_PROBLEMAS } from '../comun/protocolo-web.ts';
export { PROBLEMAS, TIPO_PROBLEMA } from './problemas.ts';

const IDENTIFICADOR_DE_CLOUDFLARE = /^[0-9a-f]{16}(?:-[A-Z]{3})?$/;
const TIPOS_NATIVOS = [TypeError, RangeError, SyntaxError, ReferenceError, URIError, EvalError] as const;
const METODOS_HTTP: ReadonlySet<string> = new Set([
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
  'TRACE',
  'CONNECT',
]);
const REINTENTO_SERVICIO_S = 3600;

const PROBLEMAS = PROBLEMAS_DEL_CONTRATO satisfies Record<CodigoErrorDeProcesamiento, string>;
const RESPUESTAS_DE_PROCESAMIENTO: Readonly<
  Record<CodigoErrorDeProcesamiento, { readonly estado: number; readonly detalle: string }>
> = {
  no_configurado: { estado: 503, detalle: 'La configuración necesaria no está disponible en este servidor.' },
  salida_invalida: { estado: 502, detalle: 'Faro no ha podido procesar el texto. Vuelve a intentarlo.' },
};

export type MotivoDelProblema = keyof typeof PROBLEMAS;

export interface Problema {
  type: string;
  title: string;
  status: number;
  detail: string;
  error: string;
  [extension: string]: unknown;
}

export interface RespuestaDeError {
  estado: number;
  cuerpo: Problema;
  cabeceras: Record<string, string>;
}

export class SolicitudInvalida extends Error {}
export class DemasiadasPeticiones extends Error {}
export class OrigenNoPermitido extends Error {}
export class TipoNoAdmitido extends Error {}
export class PlazoAgotado extends Error {}
export class PeticionCancelada extends Error {}
export class ContratoIncompatible extends Error {}

const RESPUESTAS_FIJAS: readonly (readonly [new (...argumentos: never[]) => Error, Problema])[] = [
  [
    DemasiadasPeticiones,
    problema(
      ESTADO_HTTP.demasiadasPeticiones,
      'demasiadas_peticiones',
      'Faro está recibiendo muchas consultas desde esta red. Vuelve a intentarlo más tarde.',
      { error: 'demasiadas peticiones' },
    ),
  ],
  [
    OrigenNoPermitido,
    problema(ESTADO_HTTP.prohibido, 'origen_no_permitido', 'Esta API no admite peticiones desde ese sitio web.', {
      error: 'origen no permitido',
    }),
  ],
  [
    TipoNoAdmitido,
    problema(ESTADO_HTTP.tipoNoAdmitido, 'tipo_no_admitido', `El cuerpo debe enviarse como ${TIPO_JSON}.`, {
      error: `el cuerpo debe enviarse como ${TIPO_JSON}`,
    }),
  ],
  [PeticionCancelada, problema(ESTADO_HTTP.solicitudIncorrecta, 'cancelada', 'La petición se ha cancelado.')],
  [
    PlazoAgotado,
    problema(
      ESTADO_HTTP.tiempoAgotado,
      'tiempo',
      'Faro está tardando demasiado en responder. Vuelve a intentarlo en unos minutos.',
    ),
  ],
  [
    ContratoIncompatible,
    problema(
      ESTADO_HTTP.conflicto,
      'contrato',
      'Esta página de Faro es de una versión anterior: recárgala para seguir.',
    ),
  ],
  [
    RelojAtrasado,
    problema(
      ESTADO_HTTP.solicitudIncorrecta,
      'reloj_atrasado',
      'La fecha de este dispositivo es anterior a la de los datos de Faro. Corrige la fecha y la hora del dispositivo y vuelve a intentarlo.',
      { error: 'fecha del dispositivo atrasada' },
    ),
  ],
];

function cabecerasDeReintento(estado: number): Record<string, string> {
  if (estado === ESTADO_HTTP.demasiadasPeticiones) {
    return { 'retry-after': String(Math.ceil(VENTANA_LIMITADOR_MS / MS_POR_SEGUNDO)) };
  }
  if (estado === ESTADO_HTTP.noDisponible) {
    return { 'retry-after': String(REINTENTO_SERVICIO_S) };
  }
  return {};
}

export function problema(
  estado: number,
  motivo: MotivoDelProblema,
  detalle: string,
  { error = motivo, ...extensiones }: { error?: string; [extension: string]: unknown } = {},
): Problema {
  return {
    ...extensiones,
    type: `${RAIZ_DE_LOS_PROBLEMAS}${motivo}`,
    title: PROBLEMAS[motivo],
    status: estado,
    detail: detalle,
    error,
  };
}

export function contenidoNoAdmitido(extensiones: Record<string, unknown>): Problema {
  return problema(
    ESTADO_HTTP.contenidoNoProcesable,
    'contenido_no_admitido',
    'Faro no puede tratar este texto: revisa los avisos.',
    {
      ...extensiones,
      error: CONTENIDO_NO_ADMITIDO,
    },
  );
}

export function respuestaDeProblema(cuerpo: Problema): RespuestaDeError {
  return {
    estado: cuerpo.status,
    cuerpo,
    cabeceras: cabecerasDeReintento(cuerpo.status),
  };
}

export function respuestaDeError(error: unknown): RespuestaDeError {
  const fija = RESPUESTAS_FIJAS.find(([clase]) => error instanceof clase);
  if (fija) {
    return respuestaDeProblema(fija[1]);
  }
  if (error instanceof ErrorDeProcesamiento) {
    const { estado, detalle } = RESPUESTAS_DE_PROCESAMIENTO[error.codigo];
    return respuestaDeProblema(problema(estado, error.codigo, detalle));
  }
  if (error instanceof SolicitudInvalida || error instanceof EntradaInvalida) {
    return respuestaDeProblema(
      problema(ESTADO_HTTP.solicitudIncorrecta, 'solicitud_invalida', error.message, { error: error.message }),
    );
  }
  return respuestaDeProblema(
    problema(ESTADO_HTTP.errorInterno, 'error_interno', 'Faro ha tenido un fallo interno. Vuelve a intentarlo.', {
      error: 'error interno',
    }),
  );
}

export function registrarErrorInterno(peticion: Pick<Request, 'headers' | 'method' | 'url'>, error: unknown): string {
  const ray = peticion.headers.get('cf-ray') ?? '';
  const id = IDENTIFICADOR_DE_CLOUDFLARE.test(ray) ? ray : crypto.randomUUID();
  const tipo =
    TIPOS_NATIVOS.find((clase) => error instanceof clase)?.name ?? (error instanceof Error ? 'Error' : typeof error);
  console.error(
    JSON.stringify({
      suceso: 'error interno',
      metodo: METODOS_HTTP.has(peticion.method) ? peticion.method : 'otro',
      estado: 500,
      tipo,
      peticion: id,
    }),
  );
  return id;
}

const CODIGOS_OPERATIVOS: ReadonlySet<string> = new Set([
  'ERR_SQLITE_ERROR',
  'SQLITE_BUSY',
  'SQLITE_CORRUPT',
  'SQLITE_NOTADB',
  'SQLITE_FULL',
  'no_configurado',
]);
export function registrarErrorOperativo(
  operacion: 'controles' | 'registro-conectividad' | 'descripcion-conectividad' | 'montaje-conectividad',
  error: unknown,
): void {
  registrarFallo(operacion, ESTADO_HTTP.noDisponible, error);
}
export function registrarFalloMantenimiento(
  operacion: 'registro-conectividad' | 'retirada-sesiones' | 'retirada-intentos',
  error: unknown,
): void {
  registrarFallo(operacion, null, error);
}
function registrarFallo(operacion: string, estado: number | null, error: unknown): void {
  const tipo =
    TIPOS_NATIVOS.find((clase) => error instanceof clase)?.name ?? (error instanceof Error ? 'Error' : typeof error);
  const descriptor =
    error !== null && typeof error === 'object'
      ? (Object.getOwnPropertyDescriptor(error, 'code') ?? Object.getOwnPropertyDescriptor(error, 'codigo'))
      : undefined;
  const codigo =
    descriptor &&
    'value' in descriptor &&
    typeof descriptor.value === 'string' &&
    CODIGOS_OPERATIVOS.has(descriptor.value)
      ? descriptor.value
      : null;
  console.error(
    JSON.stringify({ suceso: 'fallo operativo', operacion, estado, tipo, codigo, peticion: crypto.randomUUID() }),
  );
}
