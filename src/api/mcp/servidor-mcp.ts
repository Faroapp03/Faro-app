import { diaActual } from '../../catalogo-cursos/calendarios.ts';
import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { esObjeto } from '../../comun/json.ts';
import { hoyUtc } from '../../comun/tiempo.ts';
import { crearLimitador, type Limitador, PERSONAS_POR_AULA, VENTANA_LIMITADOR_MS } from '../../seguridad/limitador.ts';
import { MAX_CUERPO_BYTES } from '../../seguridad/limites.ts';
import { esConsultaOperativa, sanearClienteDeclarado } from '../campos-operativos.ts';
import { type ContextoApi, redDe } from '../contexto-api.ts';
import { leerTextoLimitado } from '../cuerpo.ts';
import { SolicitudInvalida } from '../errores.ts';
import {
  CABECERA_CONTRATO,
  cabecerasApi,
  comprobarPeticionPost,
  registrarErrorInterno,
  respuestaDeError,
  respuestaPreflight,
} from '../http.ts';
import { conRegistroOperativo } from '../registro-operativo.ts';
import { ambitoDeConsulta } from './consultas.ts';
import { despachar, type Respondido } from './despacho.ts';
import type { FirmadorMcp } from './firma-de-respuesta.ts';
import { fechaParaHerramienta } from './herramientas.ts';
import {
  CODIGO,
  ErrorMcp,
  errorRpc,
  type IdPeticion,
  leerMensaje,
  META,
  metaDe,
  type PeticionRpc,
} from './protocolo.ts';

export const RUTA_MCP = '/mcp';
const CONSULTAS_POR_PERSONA = 20;
const MAX_CONSULTAS_MCP_POR_RED = PERSONAS_POR_AULA * CONSULTAS_POR_PERSONA;
const ADMITIDOS_EN_MCP = {
  metodos: 'POST',
  cabeceras: `content-type, authorization, accept, mcp-protocol-version, mcp-method, mcp-name, ${CABECERA_CONTRATO}`,
};

export interface ServidorDeAgentes {
  limitador: Limitador;
  hoy: () => string;
  hoyFormacion?: () => string;
  firmador: FirmadorMcp | null;
}

function responderMcp(contexto: ContextoApi, peticion: Request, estado: number, cuerpo: unknown): Response {
  const cabeceras = cabecerasApi(peticion, contexto.origenesPermitidos);
  if (cuerpo === null) {
    const { 'content-type': _sinCuerpo, ...sinTipo } = cabeceras;
    return new Response(null, { status: estado, headers: sinTipo });
  }
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras });
}

async function atenderJsonRpc(
  contexto: ContextoApi,
  servidor: ServidorDeAgentes,
  peticion: Request,
  resolver: (mensaje: PeticionRpc) => Respondido | Promise<Respondido>,
): Promise<Respondido> {
  let id: IdPeticion | null = null;
  try {
    await comprobarAntesDeLeer(contexto, servidor, peticion);
    const mensaje = leerMensaje(await leerJson(peticion));
    if (!('metodo' in mensaje)) {
      return { estado: ESTADO_HTTP.aceptada, cuerpo: null };
    }
    id = mensaje.id;
    return await resolver(mensaje);
  } catch (error) {
    if (error instanceof ErrorMcp) {
      return { estado: error.estado, cuerpo: errorRpc(id, error) };
    }
    return errorDeLaApi(peticion, id, error);
  }
}

export function crearServidorDeAgentes(opciones: Partial<ServidorDeAgentes> = {}): ServidorDeAgentes {
  return {
    limitador: opciones.limitador ?? crearLimitador(MAX_CONSULTAS_MCP_POR_RED, VENTANA_LIMITADOR_MS),
    hoy: opciones.hoy ?? hoyUtc,
    hoyFormacion: opciones.hoyFormacion ?? opciones.hoy ?? (() => diaActual(Date.now())),
    firmador: opciones.firmador ?? null,
  };
}

export async function leerJson(peticion: Request): Promise<unknown> {
  const declarado = Number(peticion.headers.get('content-length') ?? 0);
  if (declarado > MAX_CUERPO_BYTES) {
    throw new ErrorMcp(CODIGO.peticion, 'La petición es demasiado grande', ESTADO_HTTP.solicitudIncorrecta);
  }
  let texto: string;
  try {
    texto = await leerTextoLimitado(peticion);
  } catch (error) {
    if (!(error instanceof SolicitudInvalida)) {
      throw error;
    }
    throw new ErrorMcp(CODIGO.peticion, error.message, ESTADO_HTTP.solicitudIncorrecta);
  }
  try {
    return JSON.parse(texto);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    throw new ErrorMcp(CODIGO.json, 'Parse error', ESTADO_HTTP.solicitudIncorrecta);
  }
}

export async function comprobarAntesDeLeer(
  contexto: ContextoApi,
  servidor: ServidorDeAgentes,
  peticion: Request,
): Promise<void> {
  try {
    comprobarPeticionPost(peticion, contexto.origenesPermitidos);
  } catch (error) {
    const { estado } = respuestaDeError(error);
    throw new ErrorMcp(
      CODIGO.peticion,
      estado === ESTADO_HTTP.prohibido ? 'Origen no permitido' : 'El cuerpo tiene que ser JSON',
      estado,
    );
  }
  if (!(await servidor.limitador(redDe(contexto, peticion)))) {
    throw new ErrorMcp(
      CODIGO.demasiadas,
      'Demasiadas consultas desde esta red; prueba dentro de unos minutos',
      ESTADO_HTTP.demasiadasPeticiones,
    );
  }
}

export function errorDeLaApi(peticion: Request, id: IdPeticion | null, error: unknown): Respondido {
  const { estado } = respuestaDeError(error);
  if (estado === ESTADO_HTTP.errorInterno) {
    registrarErrorInterno(peticion, error);
  }
  const errorMcp = new ErrorMcp(
    CODIGO.interno,
    estado === ESTADO_HTTP.errorInterno ? 'Error interno' : 'La consulta no ha terminado',
    estado,
  );
  return { estado, cuerpo: errorRpc(id, errorMcp) };
}

export async function atenderMcp(
  contexto: ContextoApi,
  servidor: ServidorDeAgentes,
  peticion: Request,
): Promise<Response> {
  if (peticion.method === 'OPTIONS') {
    return respuestaPreflight(peticion, contexto.origenesPermitidos, ADMITIDOS_EN_MCP);
  }
  if (peticion.method !== 'POST') {
    const respuesta = responderMcp(contexto, peticion, ESTADO_HTTP.metodoNoAdmitido, null);
    respuesta.headers.set('allow', 'POST, OPTIONS');
    return respuesta;
  }
  const { estado, cuerpo, cabeceras } = await atenderJsonRpc(contexto, servidor, peticion, (mensaje) => {
    const ambito = ambitoDeConsulta(
      contexto,
      fechaParaHerramienta(servidor, mensaje.metodo === 'tools/call' ? mensaje.parametros.name : undefined),
      peticion.signal,
    );
    const resolver = () => despachar(ambito, peticion.headers, mensaje, servidor.firmador);
    if (mensaje.metodo !== 'tools/call') {
      return resolver();
    }
    const declarada = metaDe(mensaje.parametros)[META.cliente];
    const uso = {
      canal: 'mcp',
      consulta: esConsultaOperativa(mensaje.parametros.name) ? mensaje.parametros.name : 'no_identificada',
      ...sanearClienteDeclarado(esObjeto(declarada) ? declarada.name : declarada),
    } as const;
    return conRegistroOperativo(contexto, peticion, uso, resolver);
  });
  const respuesta = responderMcp(contexto, peticion, estado, cuerpo);
  for (const [nombre, valor] of Object.entries(cabeceras ?? {})) {
    respuesta.headers.set(nombre, valor);
  }
  return respuesta;
}
