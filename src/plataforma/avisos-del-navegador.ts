import { esObjeto } from '../comun/json.ts';
import { MS_POR_MINUTO, MS_POR_SEGUNDO } from '../comun/tiempo.ts';
import { VIGENCIA_DE_LOS_AVISOS_S } from './cabeceras-web.ts';

const TIPOS_DE_AVISO = ['csp-violation', 'network-error'] as const;
const DIRECTIVA = /^[a-z][a-z-]{0,39}$/;
const ERROR_DE_RED = /^[a-z][a-z0-9_]{0,19}(?:\.[a-z0-9_]{1,30}){0,3}$/;
const CODIGOS_CSP: ReadonlySet<string> = new Set([
  'default-src',
  'script-src',
  'script-src-elem',
  'frame-src',
  'style-src',
  'style-src-elem',
  'img-src',
  'font-src',
  'connect-src',
  'manifest-src',
  'worker-src',
  'object-src',
  'frame-ancestors',
  'base-uri',
  'form-action',
  'require-trusted-types-for',
  'trusted-types',
  'report-to',
]);
const CODIGOS_RED: ReadonlySet<string> = new Set([
  'http.error',
  'dns.name_not_resolved',
  'dns.address_changed',
  'tcp.timed_out',
]);

const NO_SON_FALLOS: ReadonlySet<string> = new Set(['abandoned', 'ok']);
const PRIMER_ESTADO_DE_FALLO = 500;
const ULTIMO_ESTADO = 599;
const ERROR_HTTP_DE_NEL = 'http.error';
const LARGO_HASTA_LA_HORA = 13;
const MS_POR_HORA = 60 * MS_POR_MINUTO;
const MAX_EDAD_MS = VIGENCIA_DE_LOS_AVISOS_S * MS_POR_SEGUNDO;

type TipoDeAviso = (typeof TIPOS_DE_AVISO)[number];

export interface AvisoMinimo {
  tipo: TipoDeAviso;
  codigo: string;
  estado?: number;
  origen: string;
  hora: string;
}

export type MotivoDeDescarte = 'forma' | 'tipo' | 'origen' | 'edad' | 'no_es_fallo';

export interface AvisosDelEnvio {
  avisos: AvisoMinimo[];
  descartados: Partial<Record<MotivoDeDescarte | 'exceso', number>>;
}

function esTipoDeAviso(valor: unknown): valor is TipoDeAviso {
  return typeof valor === 'string' && TIPOS_DE_AVISO.some((tipo) => tipo === valor);
}

function horaDelInforme(edad: unknown, ahoraMs: number): string | null {
  if (typeof edad !== 'number' || !Number.isFinite(edad) || edad < 0 || edad > MAX_EDAD_MS) {
    return null;
  }
  const enPunto = Math.floor((ahoraMs - edad) / MS_POR_HORA) * MS_POR_HORA;
  return `${new Date(enPunto).toISOString().slice(0, LARGO_HASTA_LA_HORA)}:00Z`;
}

function direccionPropia(url: unknown, origenPropio: string): URL | null {
  if (typeof url !== 'string') {
    return null;
  }
  try {
    const direccion = new URL(url);
    return direccion.origin === origenPropio ? direccion : null;
  } catch {
    return null;
  }
}

function codigoDeLaCsp(cuerpo: Record<string, unknown>): string | null {
  const directiva = cuerpo.effectiveDirective;
  if (typeof directiva !== 'string' || !DIRECTIVA.test(directiva)) {
    return null;
  }
  return CODIGOS_CSP.has(directiva) ? directiva : 'otro';
}

function estadoDeFallo(cuerpo: Record<string, unknown>): number | undefined {
  const estado = cuerpo.status_code;
  if (typeof estado !== 'number' || !Number.isInteger(estado)) {
    return undefined;
  }
  return estado >= PRIMER_ESTADO_DE_FALLO && estado <= ULTIMO_ESTADO ? estado : undefined;
}

type CodigoDelAviso = Pick<AvisoMinimo, 'codigo' | 'estado'>;

function codigoDeRed(cuerpo: Record<string, unknown>): CodigoDelAviso | MotivoDeDescarte {
  const tipo = cuerpo.type;
  if (typeof tipo !== 'string' || !ERROR_DE_RED.test(tipo)) {
    return 'forma';
  }
  if (NO_SON_FALLOS.has(tipo)) {
    return 'no_es_fallo';
  }
  if (tipo !== ERROR_HTTP_DE_NEL) {
    return { codigo: CODIGOS_RED.has(tipo) ? tipo : 'otro' };
  }
  const estado = estadoDeFallo(cuerpo);
  return estado === undefined ? 'no_es_fallo' : { codigo: tipo, estado };
}

function codigoDelInforme(tipo: TipoDeAviso, cuerpo: Record<string, unknown>): CodigoDelAviso | MotivoDeDescarte {
  if (tipo === 'network-error') {
    return codigoDeRed(cuerpo);
  }
  const codigo = codigoDeLaCsp(cuerpo);
  return codigo === null ? 'forma' : { codigo };
}

export function avisoMinimo(informe: unknown, origenPropio: string, ahoraMs: number): AvisoMinimo | MotivoDeDescarte {
  if (!esObjeto(informe) || !esObjeto(informe.body)) {
    return 'forma';
  }
  if (!esTipoDeAviso(informe.type)) {
    return 'tipo';
  }
  const direccion = direccionPropia(informe.url, origenPropio);
  if (direccion === null) {
    return 'origen';
  }
  const hora = horaDelInforme(informe.age, ahoraMs);
  if (hora === null) {
    return 'edad';
  }
  const codigo = codigoDelInforme(informe.type, informe.body);
  if (typeof codigo === 'string') {
    return codigo;
  }
  return { tipo: informe.type, ...codigo, origen: direccion.origin, hora };
}

export function avisosDelEnvio(
  datos: unknown,
  origenPropio: string,
  ahoraMs: number,
  maximo: number,
): AvisosDelEnvio | null {
  if (!Array.isArray(datos)) {
    return null;
  }
  const resultado: AvisosDelEnvio = { avisos: [], descartados: {} };
  for (const informe of datos.slice(0, maximo)) {
    const aviso = avisoMinimo(informe, origenPropio, ahoraMs);
    if (typeof aviso === 'string') {
      resultado.descartados[aviso] = (resultado.descartados[aviso] ?? 0) + 1;
    } else {
      resultado.avisos.push(aviso);
    }
  }
  if (datos.length > maximo) {
    resultado.descartados.exceso = datos.length - maximo;
  }
  return resultado;
}
