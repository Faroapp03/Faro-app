import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { RUTA_DE_LA_ENCUESTA, RUTA_DE_LA_ENCUESTA_ABIERTA } from '../../encuesta/punto-publico.ts';
import {
  clavesValidas,
  noDisponible,
  type OpcionesEntradaPortal,
  origenSeguro,
  RUTA_ENTRADA_PORTAL,
  responderEntradaPortal,
  sinAcceso,
} from '../entrada-del-portal.ts';
import { RUTA_ESTADO_DEL_PORTAL } from '../estado-del-portal.ts';
import {
  COOKIE,
  comprobarPermisoEncuesta,
  permisoEncuesta,
  tokenSesionPortal,
  verificarTokenSesionPortal,
} from '../sesion-del-portal.ts';
import { esEnvioDeAvisos } from './canales-portal.ts';
import { PANTALLA_ACCESO, respuestaSinSesion } from './sin-sesion.ts';

const CABECERA_ENCUESTA = 'x-faro-encuesta';
const ENVIOS = new Set([RUTA_DE_LA_ENCUESTA, RUTA_DE_LA_ENCUESTA_ABIERTA]);

export interface OpcionesAccesoPortal extends OpcionesEntradaPortal {
  readonly sesionActiva: (huella: string) => Promise<boolean>;
  readonly revocarSesion: (huella: string) => Promise<void>;
  readonly paginaAcceso: (peticion: Request) => Response | Promise<Response>;
  readonly delegar: (peticion: Request) => Promise<Response>;
  readonly consultaDelegada?: {
    readonly comprobar: (token: string, signal: AbortSignal) => Promise<boolean | undefined>;
    readonly delegar: (peticion: Request) => Promise<Response>;
  };
}

export function sinCookiePortal(peticion: Request): Request {
  const headers = new Headers(peticion.headers);
  const cookies = (headers.get('cookie') ?? '')
    .split(';')
    .map((c) => c.trim())
    .filter((c) => c && !c.startsWith(`${COOKIE}=`));
  if (cookies.length) {
    headers.set('cookie', cookies.join('; '));
  } else {
    headers.delete('cookie');
  }
  return new Request(peticion, { headers });
}
async function salir(
  peticion: Request,
  opciones: OpcionesAccesoPortal & { firma: string },
  ahora: number,
): Promise<Response> {
  if (peticion.method !== 'POST') {
    return sinAcceso(ESTADO_HTTP.metodoNoAdmitido);
  }
  if (!origenSeguro(peticion)) {
    return sinAcceso(ESTADO_HTTP.prohibido);
  }
  const token = tokenSesionPortal(peticion.headers);
  const sesion = token ? await verificarTokenSesionPortal(token, opciones.firma, ahora) : null;
  if (sesion) {
    try {
      await opciones.revocarSesion(sesion.huella);
    } catch {
      return noDisponible();
    }
  }
  return Response.json(
    { ok: true },
    {
      headers: {
        'cache-control': 'no-store',
        'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict`,
      },
    },
  );
}
export async function responderAccesoPortal(peticion: Request, opciones: OpcionesAccesoPortal): Promise<Response> {
  const url = new URL(peticion.url);
  if (url.pathname === RUTA_ENTRADA_PORTAL) {
    return responderEntradaPortal(peticion, opciones);
  }
  if (url.protocol !== 'https:') {
    return sinAcceso(ESTADO_HTTP.prohibido);
  }
  if (!clavesValidas(opciones)) {
    return noDisponible();
  }
  const ahora = opciones.ahora?.() ?? Date.now();
  if (!Number.isSafeInteger(ahora) || ahora < 0) {
    return noDisponible();
  }
  const sinSesion = peticion.headers.has(CABECERA_ENCUESTA) || !peticion.headers.has('cookie');
  if (sinSesion && peticion.method === 'POST' && ENVIOS.has(url.pathname)) {
    return enviarSinSesion(peticion, url, opciones, ahora);
  }
  if (esEnvioDeAvisos(peticion)) {
    return opciones.delegar(sinCookiePortal(peticion));
  }
  if (url.pathname === '/acceso-web/salir') {
    return salir(peticion, opciones, ahora);
  }
  return responderPeticionPortal(peticion, opciones, ahora);
}
async function enviarSinSesion(
  peticion: Request,
  url: URL,
  opciones: OpcionesAccesoPortal & { firma: string },
  ahora: number,
): Promise<Response> {
  const permiso = peticion.headers.get(CABECERA_ENCUESTA) ?? '';
  if (url.search || !origenSeguro(peticion)) {
    return sinAcceso(ESTADO_HTTP.prohibido);
  }
  if (!(await comprobarPermisoEncuesta(permiso, opciones.firma, url.origin, ahora))) {
    const rechazo = sinAcceso(ESTADO_HTTP.prohibido);
    rechazo.headers.set(CABECERA_ENCUESTA, 'renovar');
    return rechazo;
  }
  const headers = new Headers();
  for (const nombre of ['content-type', 'content-length']) {
    const valor = peticion.headers.get(nombre);
    if (valor !== null) {
      headers.set(nombre, valor);
    }
  }
  return opciones.delegar(new Request(peticion, { headers }));
}

async function comprobarSesion(
  token: string,
  signal: AbortSignal,
  opciones: OpcionesAccesoPortal & { firma: string },
  ahora: number,
): Promise<boolean> {
  const comprobada = await opciones.consultaDelegada?.comprobar(token, signal);
  if (comprobada !== undefined) {
    return comprobada;
  }
  const sesion = await verificarTokenSesionPortal(token, opciones.firma, ahora);
  return sesion !== null && opciones.sesionActiva(sesion.huella);
}
async function responderPeticionPortal(
  peticion: Request,
  opciones: OpcionesAccesoPortal & { firma: string },
  ahora: number,
): Promise<Response> {
  const url = new URL(peticion.url);
  const token = url.pathname !== PANTALLA_ACCESO ? tokenSesionPortal(peticion.headers) : null;
  let activa: boolean;
  try {
    activa = token ? await comprobarSesion(token, peticion.signal, opciones, ahora) : false;
  } catch {
    return noDisponible();
  }
  if (activa && url.pathname === RUTA_ESTADO_DEL_PORTAL) {
    return estadoConPortal(peticion.method, opciones.firma, url.origin, ahora);
  }
  if (activa) {
    const respuesta = await (opciones.consultaDelegada
      ? opciones.consultaDelegada.delegar(peticion)
      : opciones.delegar(sinCookiePortal(peticion)));
    const salida = new Response(respuesta.body, respuesta);
    salida.headers.set('cache-control', 'no-store');
    salida.headers.set('x-faro-portal', 'privado');
    return salida;
  }
  if (url.pathname === PANTALLA_ACCESO && (peticion.method === 'GET' || peticion.method === 'HEAD')) {
    return pantallaDeAcceso(peticion, opciones);
  }
  return respuestaSinSesion(peticion);
}
async function estadoConPortal(metodo: string, firma: string, origen: string, ahora: number): Promise<Response> {
  if (metodo !== 'GET' && metodo !== 'HEAD') {
    const rechazo = sinAcceso(ESTADO_HTTP.metodoNoAdmitido);
    rechazo.headers.set('allow', 'GET, HEAD');
    return rechazo;
  }
  const estado = Response.json({ portal: true }, { headers: { 'cache-control': 'no-store' } });
  if (metodo === 'HEAD') {
    return new Response(null, estado);
  }
  estado.headers.set(CABECERA_ENCUESTA, await permisoEncuesta(firma, origen, ahora));
  return estado;
}
async function pantallaDeAcceso(peticion: Request, opciones: OpcionesAccesoPortal): Promise<Response> {
  const pantalla = await opciones.paginaAcceso(peticion);
  const headers = new Headers(pantalla.headers);
  headers.set('cache-control', 'no-store');
  return new Response(peticion.method === 'HEAD' ? null : pantalla.body, { status: pantalla.status, headers });
}
