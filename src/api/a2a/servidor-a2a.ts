import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { sha256Hex } from '../../comun/huella.ts';
import { esObjeto } from '../../comun/json.ts';
import { esConsultaOperativa } from '../campos-operativos.ts';
import type { ContextoApi } from '../contexto-api.ts';
import { TIPO_JSON } from '../errores.ts';
import { cabecerasApi, respuestaPreflight } from '../http.ts';
import { ambitoDeConsulta } from '../mcp/consultas.ts';
import type { Respondido } from '../mcp/despacho.ts';
import { fechaParaHerramienta, HERRAMIENTA_DE_BUSQUEDA, llamarHerramientaConElMotor } from '../mcp/herramientas.ts';
import { CODIGO, ErrorMcp, errorRpc, type IdPeticion, leerMensaje, respuestaRpc } from '../mcp/protocolo.ts';
import { comprobarAntesDeLeer, errorDeLaApi, leerJson, type ServidorDeAgentes } from '../mcp/servidor-mcp.ts';
import { conRegistroOperativo } from '../registro-operativo.ts';
import { tarjetaDeAgente, VERSION_A2A } from './tarjeta.ts';

const ERROR_A2A = {
  tareaNoEncontrada: -32001,
  avisosNoAdmitidos: -32003,
  operacionNoAdmitida: -32004,
  contenidoNoAdmitido: -32005,
  sinTarjetaAmpliada: -32007,
  versionNoAdmitida: -32009,
} as const;
const CACHE_TARJETA_S = 3600;
const ADMITIDOS_EN_A2A = { metodos: 'POST', cabeceras: 'content-type, authorization, a2a-version, a2a-extensions' };
const CARACTERES_DEL_ETAG = 32;
const METODOS_DE_TAREAS = new Set(['GetTask', 'CancelTask', 'SubscribeToTask']);
const METODOS_DE_AVISOS = new Set([
  'CreateTaskPushNotificationConfig',
  'GetTaskPushNotificationConfig',
  'ListTaskPushNotificationConfigs',
  'DeleteTaskPushNotificationConfig',
]);
const METODOS_DE_FLUJO_Y_LISTA = new Set(['SendStreamingMessage', 'ListTasks']);
const VERSION_A2A_SIN_CABECERA = '0.3';

function comprobarVersion(cabeceras: Headers): void {
  const pedida = cabeceras.get('a2a-version')?.trim() || VERSION_A2A_SIN_CABECERA;
  if (pedida !== VERSION_A2A) {
    throw new ErrorMcp(ERROR_A2A.versionNoAdmitida, 'Versión de A2A no admitida', ESTADO_HTTP.correcto, {
      admitidas: [VERSION_A2A],
    });
  }
}

function pedidoDe(mensaje: unknown): { name: unknown; arguments: unknown } {
  const partes = esObjeto(mensaje) && Array.isArray(mensaje.parts) ? mensaje.parts.filter(esObjeto) : [];
  if (partes.length === 0) {
    throw new ErrorMcp(CODIGO.parametros, 'El mensaje necesita al menos una parte');
  }
  const datos = partes.find((parte) => 'data' in parte)?.data;
  if (datos !== undefined) {
    if (!esObjeto(datos)) {
      throw new ErrorMcp(CODIGO.parametros, 'La parte de datos es {"skill": …, "arguments": {…}}');
    }
    return { name: datos.skill, arguments: datos.arguments ?? {} };
  }
  const texto = partes
    .map((parte) => (typeof parte.text === 'string' ? parte.text : ''))
    .join(' ')
    .trim();
  if (texto) {
    return { name: HERRAMIENTA_DE_BUSQUEDA, arguments: { texto } };
  }
  throw new ErrorMcp(ERROR_A2A.contenidoNoAdmitido, 'Este agente lee partes de texto o de datos JSON, no archivos');
}

async function enviarMensaje(
  contexto: ContextoApi,
  servidor: ServidorDeAgentes,
  solicitud: { parametros: Record<string, unknown>; peticion: Request },
) {
  const mensaje = solicitud.parametros.message;
  const pedido = pedidoDe(mensaje);
  const ambito = ambitoDeConsulta(contexto, fechaParaHerramienta(servidor, pedido.name), solicitud.peticion.signal);
  const uso = { canal: 'a2a', habilidad: esConsultaOperativa(pedido.name) ? pedido.name : 'no_identificada' } as const;
  const resultado = await conRegistroOperativo(contexto, solicitud.peticion, uso, () =>
    llamarHerramientaConElMotor(ambito, pedido),
  );
  const parte = !('structuredContent' in resultado)
    ? { text: resultado.content[0]?.text ?? '', mediaType: 'text/plain' }
    : { data: resultado.structuredContent, mediaType: TIPO_JSON };
  const idDeContexto =
    esObjeto(mensaje) && typeof mensaje.contextId === 'string' ? mensaje.contextId : crypto.randomUUID();
  return { message: { role: 'ROLE_AGENT', messageId: crypto.randomUUID(), contextId: idDeContexto, parts: [parte] } };
}

async function atenderMetodo(
  contexto: ContextoApi,
  servidor: ServidorDeAgentes,
  pedido: { metodo: string; parametros: Record<string, unknown>; peticion: Request },
) {
  const { metodo, parametros } = pedido;
  if (metodo === 'SendMessage') {
    return enviarMensaje(contexto, servidor, { parametros, peticion: pedido.peticion });
  }
  if (METODOS_DE_TAREAS.has(metodo)) {
    throw new ErrorMcp(ERROR_A2A.tareaNoEncontrada, 'Este agente no crea tareas: cada mensaje se responde enseguida');
  }
  if (METODOS_DE_AVISOS.has(metodo)) {
    throw new ErrorMcp(ERROR_A2A.avisosNoAdmitidos, 'Este agente no envía avisos');
  }
  if (METODOS_DE_FLUJO_Y_LISTA.has(metodo)) {
    throw new ErrorMcp(ERROR_A2A.operacionNoAdmitida, `No admitido: ${metodo}`);
  }
  if (metodo === 'GetExtendedAgentCard') {
    throw new ErrorMcp(ERROR_A2A.sinTarjetaAmpliada, 'No hay tarjeta ampliada');
  }
  throw new ErrorMcp(CODIGO.metodo, 'Método desconocido');
}

async function atenderPost(contexto: ContextoApi, servidor: ServidorDeAgentes, peticion: Request): Promise<Respondido> {
  let id: IdPeticion | null = null;
  try {
    await comprobarAntesDeLeer(contexto, servidor, peticion);
    const mensaje = leerMensaje(await leerJson(peticion));
    if (!('metodo' in mensaje)) {
      return { estado: 202, cuerpo: null };
    }
    id = mensaje.id;
    comprobarVersion(peticion.headers);
    return {
      estado: 200,
      cuerpo: respuestaRpc(
        mensaje.id,
        await atenderMetodo(contexto, servidor, { metodo: mensaje.metodo, parametros: mensaje.parametros, peticion }),
      ),
    };
  } catch (error) {
    if (error instanceof ErrorMcp) {
      return { estado: error.estado, cuerpo: errorRpc(id, error) };
    }
    return errorDeLaApi(peticion, id, error);
  }
}

interface TarjetaSerializada {
  texto: string;
  etiqueta: string;
}

const MAX_ORIGENES_EN_CACHE = 8;
const TARJETAS_POR_ORIGEN = new Map<string, TarjetaSerializada>();

function tarjetaSerializada(origen: string): TarjetaSerializada {
  const clave = origen;
  const guardada = TARJETAS_POR_ORIGEN.get(clave);
  if (guardada) {
    return guardada;
  }
  const texto = JSON.stringify(tarjetaDeAgente(origen));
  const nueva = { texto, etiqueta: `"${sha256Hex(texto).slice(0, CARACTERES_DEL_ETAG)}"` };
  if (TARJETAS_POR_ORIGEN.size >= MAX_ORIGENES_EN_CACHE) {
    TARJETAS_POR_ORIGEN.clear();
  }
  TARJETAS_POR_ORIGEN.set(clave, nueva);
  return nueva;
}

export async function responderTarjeta(contexto: ContextoApi, peticion: Request): Promise<Response> {
  const cabeceras = cabecerasApi(peticion, contexto.origenesPermitidos);
  if (peticion.method !== 'GET' && peticion.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { ...cabeceras, allow: 'GET, HEAD' } });
  }
  const { texto, etiqueta } = tarjetaSerializada(new URL(peticion.url).origin);
  const conCache = { ...cabeceras, 'cache-control': `public, max-age=${CACHE_TARJETA_S}`, etag: etiqueta };
  if (peticion.headers.get('if-none-match') === etiqueta) {
    return new Response(null, { status: 304, headers: conCache });
  }
  return new Response(peticion.method === 'HEAD' ? null : texto, { status: 200, headers: conCache });
}

export async function atenderA2a(
  contexto: ContextoApi,
  servidor: ServidorDeAgentes,
  peticion: Request,
): Promise<Response> {
  if (peticion.method === 'OPTIONS') {
    return respuestaPreflight(peticion, contexto.origenesPermitidos, ADMITIDOS_EN_A2A);
  }
  const cabeceras = cabecerasApi(peticion, contexto.origenesPermitidos);
  if (peticion.method !== 'POST') {
    return new Response(null, { status: 405, headers: { ...cabeceras, allow: 'POST, OPTIONS' } });
  }
  const { estado, cuerpo, cabeceras: adicionales } = await atenderPost(contexto, servidor, peticion);
  return new Response(cuerpo === null ? null : JSON.stringify(cuerpo), {
    status: estado,
    headers: { ...cabeceras, ...adicionales },
  });
}
