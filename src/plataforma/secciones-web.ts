import {
  type DocumentoSecciones,
  leerDocumentoSecciones,
  politicaSeccionesInicial,
  seccionDeLaRuta,
} from '../administracion/secciones-web.js';
import { dentroDelPlazo } from '../api/plazo.ts';
import { ESTADO_HTTP } from '../comun/estados-http.ts';

export const RUTA_SECCIONES = '/secciones.json';
export const PLAZO_SECCIONES_MS = 2_000;
export type LectorSeccionesWeb = (senal: AbortSignal) => Promise<DocumentoSecciones>;

function sinContenido(estado: number): Response {
  return new Response(null, { status: estado, headers: { 'cache-control': 'no-store' } });
}

function noDisponible(error: unknown, retirada: AbortSignal): Response {
  if (!retirada.aborted) {
    const motivo = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error(`La disponibilidad de las secciones de la web no se ha podido leer: ${motivo}`);
  }
  return sinContenido(ESTADO_HTTP.noDisponible);
}

async function leerDisponibilidad(lector: LectorSeccionesWeb, retirada: AbortSignal): Promise<DocumentoSecciones> {
  return dentroDelPlazo(
    async (senal) => {
      const documento = leerDocumentoSecciones(await lector(senal));
      senal.throwIfAborted();
      return documento;
    },
    PLAZO_SECCIONES_MS,
    retirada,
  );
}

export async function respuestaDeSecciones(
  peticion: Pick<Request, 'method' | 'signal'>,
  lector?: LectorSeccionesWeb,
): Promise<Response> {
  if (peticion.method !== 'GET' && peticion.method !== 'HEAD') {
    const respuesta = sinContenido(ESTADO_HTTP.metodoNoAdmitido);
    respuesta.headers.set('allow', 'GET, HEAD');
    return respuesta;
  }
  try {
    const documento = lector
      ? await leerDisponibilidad(lector, peticion.signal)
      : { version: 3, revision: 0, secciones: politicaSeccionesInicial() };
    return new Response(peticion.method === 'HEAD' ? null : JSON.stringify(documento), {
      headers: { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return noDisponible(error, peticion.signal);
  }
}

export async function comprobarSeccionWeb(
  camino: string,
  retirada: AbortSignal,
  lector?: LectorSeccionesWeb,
): Promise<Response | undefined> {
  const seccion = seccionDeLaRuta(camino);
  if (!seccion) {
    return undefined;
  }
  if (!lector) {
    return politicaSeccionesInicial()[seccion] ? undefined : sinContenido(ESTADO_HTTP.noEncontrado);
  }
  try {
    const documento = await leerDisponibilidad(lector, retirada);
    return documento.secciones[seccion] ? undefined : sinContenido(ESTADO_HTTP.noEncontrado);
  } catch (error) {
    return noDisponible(error, retirada);
  }
}

export function esPaginaEncuestaAbierta(url: URL): boolean {
  return url.pathname === '/encuesta.html' && url.searchParams.get('modo') === 'abierta';
}
