import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { esObjeto } from '../../comun/json.ts';
import { firmaPortalValida, verificarTokenSesionPortal } from '../sesion-del-portal.ts';
import type { EspacioAccesoPublicoDurable } from './durable.ts';
import { MAX_RESPUESTA, PLAZO_CLIENTE_MS } from './durable-limites.ts';
import { AlmacenPublicoNoDisponible, conPlazo } from './durable-mensajes.ts';
import { epocaDeEntradaPortal, NOMBRE_DEL_REGISTRO, ORIGEN_DEL_REGISTRO } from './entrada-portal-durable.ts';
import { jsonLimitado } from './respuesta-durable.ts';
import type { AlmacenSesionPortalSqlite } from './sesion-portal-sqlite.ts';

export const RUTA_CONSULTA_PORTAL = '/portal/consultar-v1';
const TOKEN = 'x-faro-token-del-portal';
const EPOCA = 'x-faro-epoca-del-portal';
const PROTOCOLO = 'x-faro-consulta-del-portal';
const MAX_TOKEN = 96;
const PLAZO_REINTENTO_MS = 1000;
const MILISEGUNDOS = 1000;

interface EntornoConsultaPortal {
  readonly FARO_EPOCA_CALCULO?: unknown;
  readonly FARO_SESION_PORTAL?: unknown;
}

export async function consultarSesionPortal(
  espacio: EspacioAccesoPublicoDurable | undefined,
  entorno: EntornoConsultaPortal,
  token: string,
  signal: AbortSignal,
): Promise<boolean | undefined> {
  signal.throwIfAborted();
  const epoca = epocaDeEntradaPortal(entorno);
  if (!espacio || !epoca || token.length > MAX_TOKEN) {
    return undefined;
  }
  const id = espacio.idFromName(NOMBRE_DEL_REGISTRO);
  const headers = { [TOKEN]: token, [EPOCA]: epoca };
  const consultar = (ms: number) =>
    conPlazo(ms, (plazo) => leerDelRegistro(espacio, id, headers, AbortSignal.any([signal, plazo])));
  try {
    return await consultar(PLAZO_CLIENTE_MS);
  } catch (error) {
    signal.throwIfAborted();
    if (
      !(error instanceof FalloDeTransporte || esPlazoPropio(error)) ||
      !firmaPortalValida(entorno.FARO_SESION_PORTAL)
    ) {
      throw error;
    }
    const sesion = await verificarTokenSesionPortal(token, entorno.FARO_SESION_PORTAL, Date.now());
    signal.throwIfAborted();
    if (!sesion) {
      return false;
    }
    if (!sePuedeReintentar(error)) {
      throw error;
    }
    return consultar(PLAZO_REINTENTO_MS);
  }
}

class FalloDeTransporte extends Error {}

async function leerDelRegistro(
  espacio: EspacioAccesoPublicoDurable,
  id: unknown,
  headers: Record<string, string>,
  limite: AbortSignal,
) {
  const peticion = new Request(ORIGEN_DEL_REGISTRO + RUTA_CONSULTA_PORTAL, { method: 'POST', headers, signal: limite });
  let respuesta: Response;
  try {
    respuesta = await espacio.get(id).fetch(peticion);
  } catch (causa) {
    throw new FalloDeTransporte('Enlace del portal no disponible', { cause: causa });
  }
  limite.throwIfAborted();
  return leerResultadoConsulta(respuesta, limite);
}

function esPlazoPropio(error: unknown): boolean {
  return error instanceof AlmacenPublicoNoDisponible && error.causa === 'plazo-registro';
}

function sePuedeReintentar(error: unknown): boolean {
  if (esPlazoPropio(error)) {
    return true;
  }
  const causa: unknown = error instanceof FalloDeTransporte ? error.cause : undefined;
  return esObjeto(causa) && causa.retryable === true && causa.overloaded !== true;
}

async function leerResultadoConsulta(respuesta: Response, limite: AbortSignal): Promise<boolean | undefined> {
  const marca = respuesta.headers.get(PROTOCOLO);
  const estado = respuesta.status;
  if (marca === '1' && estado === ESTADO_HTTP.sinContenido && respuesta.body === null) {
    return true;
  }
  if (marca === '1' && estado === ESTADO_HTTP.prohibido) {
    await respuesta.body?.cancel();
    return false;
  }
  if (
    estado === ESTADO_HTTP.solicitudIncorrecta &&
    marca === null &&
    respuesta.headers.get('content-type') === 'application/json'
  ) {
    const valor = await jsonLimitado(respuesta, MAX_RESPUESTA, limite);
    if (esObjeto(valor) && Object.keys(valor).length === 1 && valor.error === 'solicitud_invalida') {
      return undefined;
    }
  } else {
    await respuesta.body?.cancel();
  }
  throw new Error('Consulta de sesión no disponible');
}

export async function responderConsultaPortal(
  peticion: Request,
  entorno: EntornoConsultaPortal,
  sesiones: Pick<AlmacenSesionPortalSqlite, 'activa'>,
): Promise<Response> {
  let estado: number = ESTADO_HTTP.noDisponible;
  try {
    const epoca = epocaDeEntradaPortal(entorno);
    const token = peticion.headers.get(TOKEN);
    const firma = entorno.FARO_SESION_PORTAL;
    if (
      epoca &&
      peticion.headers.get(EPOCA) === epoca &&
      firmaPortalValida(firma) &&
      !peticion.body &&
      token &&
      token.length <= MAX_TOKEN
    ) {
      const sesion = await verificarTokenSesionPortal(token, firma, Date.now());
      const activa = sesion !== null && sesiones.activa(sesion.huella, Math.floor(Date.now() / MILISEGUNDOS));
      estado = activa ? ESTADO_HTTP.sinContenido : ESTADO_HTTP.prohibido;
    }
  } catch {}
  return new Response(null, { status: estado, headers: { [PROTOCOLO]: '1', 'cache-control': 'no-store' } });
}
