import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { esObjeto } from '../../comun/json.ts';

export const VERSION_MODERNA = '2026-07-28';
export const VERSIONES_ANTERIORES = ['2025-11-25', '2025-06-18', '2025-03-26'] as const;
export const VERSIONES = [VERSION_MODERNA, ...VERSIONES_ANTERIORES] as const;
export const VERSION_SIN_CABECERA = '2025-03-26';

export const META = {
  version: 'io.modelcontextprotocol/protocolVersion',
  capacidades: 'io.modelcontextprotocol/clientCapabilities',
  cliente: 'io.modelcontextprotocol/clientInfo',
  servidor: 'io.modelcontextprotocol/serverInfo',
} as const;

export const CODIGO = {
  json: -32700,
  peticion: -32600,
  metodo: -32601,
  parametros: -32602,
  interno: -32603,
  cabeceras: -32020,
  version: -32022,
  demasiadas: -31429,
} as const;

const CABECERA_EN_BASE64 = /^=\?base64\?([A-Za-z0-9+/=]*)\?=$/;
const ASCII_DE_CABECERA = /^[\x20-\x7e\t]*$/;

export type IdPeticion = string | number;

export class ErrorMcp extends Error {
  readonly codigo: number;
  readonly estado: number;
  readonly datos: unknown;

  constructor(codigo: number, mensaje: string, estado = 200, datos?: unknown) {
    super(mensaje);
    this.codigo = codigo;
    this.estado = estado;
    this.datos = datos;
  }
}

export interface PeticionRpc {
  id: IdPeticion;
  metodo: string;
  parametros: Record<string, unknown>;
}

export type MensajeSinRespuesta = { tipo: 'sin-respuesta' };

export interface RespuestaRpc {
  jsonrpc: '2.0';
  id: IdPeticion;
  result: unknown;
}

export interface ErrorRpc {
  jsonrpc: '2.0';
  id: IdPeticion | null;
  error: { code: number; message: string; data?: unknown };
}

function esId(valor: unknown): valor is IdPeticion {
  return typeof valor === 'string' || (typeof valor === 'number' && Number.isInteger(valor));
}

export function leerMensaje(cuerpo: unknown): PeticionRpc | MensajeSinRespuesta {
  if (!esObjeto(cuerpo) || cuerpo.jsonrpc !== '2.0') {
    throw new ErrorMcp(CODIGO.peticion, 'Se esperaba un único mensaje JSON-RPC 2.0', ESTADO_HTTP.solicitudIncorrecta);
  }
  const esRespuesta = !('method' in cuerpo) && ('result' in cuerpo || 'error' in cuerpo) && esId(cuerpo.id);
  if (esRespuesta) {
    return { tipo: 'sin-respuesta' };
  }
  if (typeof cuerpo.method !== 'string' || cuerpo.method === '') {
    throw new ErrorMcp(CODIGO.peticion, 'Falta el método', ESTADO_HTTP.solicitudIncorrecta);
  }
  if ('params' in cuerpo && !esObjeto(cuerpo.params)) {
    throw new ErrorMcp(CODIGO.peticion, 'Los parámetros tienen que ser un objeto', ESTADO_HTTP.solicitudIncorrecta);
  }
  if (!('id' in cuerpo)) {
    return { tipo: 'sin-respuesta' };
  }
  if (!esId(cuerpo.id)) {
    throw new ErrorMcp(CODIGO.peticion, 'El identificador no es válido', ESTADO_HTTP.solicitudIncorrecta);
  }
  return { id: cuerpo.id, metodo: cuerpo.method, parametros: esObjeto(cuerpo.params) ? cuerpo.params : {} };
}

export function metaDe(parametros: Record<string, unknown>): Record<string, unknown> {
  return esObjeto(parametros._meta) ? parametros._meta : {};
}

export function respuestaRpc(id: IdPeticion, resultado: unknown): RespuestaRpc {
  return {
    jsonrpc: '2.0',
    id,
    result: resultado,
  };
}

export function errorRpc(id: IdPeticion | null, error: ErrorMcp): ErrorRpc {
  const detalle = {
    code: error.codigo,
    message: error.message,
    ...(error.datos === undefined ? {} : { data: error.datos }),
  };
  return { jsonrpc: '2.0', id, error: detalle };
}

export function valorDeCabecera(crudo: string): string | null {
  const codificado = CABECERA_EN_BASE64.exec(crudo);
  if (!codificado) {
    return ASCII_DE_CABECERA.test(crudo) ? crudo : null;
  }
  try {
    const bytes = Uint8Array.from(atob(codificado[1] ?? ''), (letra) => letra.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    if (!(error instanceof DOMException || error instanceof TypeError)) {
      throw error;
    }
    return null;
  }
}
