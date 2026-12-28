import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { DEL_PORTAL_PRIVADO } from '../cabeceras-portal.ts';
import { esNavegacion } from '../navegacion.ts';

export const PANTALLA_ACCESO = '/acceso-web';
export const PARAMETRO_RETORNO = 'volver';
export const RETORNO_POR_DEFECTO = '/inicio.html';
const MAX_RETORNO = 512;
const ORIGEN_PROPIO = 'https://faro.invalid';
const CONTROL = /\p{Cc}/u;
const SIN_GUARDAR = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } as const;
function deUnaSolaBarra(ruta: string): boolean {
  return ruta.startsWith('/') && !ruta.startsWith('//') && !ruta.includes('\\') && !CONTROL.test(ruta);
}

function descodificada(ruta: string): string | null {
  try {
    return decodeURIComponent(ruta);
  } catch {
    return null;
  }
}

export function retornoValido(valor: string | null): string {
  if (
    valor === null ||
    valor.length > MAX_RETORNO ||
    !valor.startsWith('/') ||
    valor.includes('\\') ||
    CONTROL.test(valor)
  ) {
    return RETORNO_POR_DEFECTO;
  }
  const url = new URL(valor, ORIGEN_PROPIO);
  const legible = descodificada(url.pathname);
  const ruta = `${url.pathname}${url.search}`;
  if (
    url.origin !== ORIGEN_PROPIO ||
    !deUnaSolaBarra(url.pathname) ||
    legible === null ||
    !deUnaSolaBarra(legible) ||
    ruta.length > MAX_RETORNO
  ) {
    return RETORNO_POR_DEFECTO;
  }
  const normalizada = new URL(legible, ORIGEN_PROPIO).pathname;
  return [url.pathname, legible, normalizada].some(esPantallaDeAcceso) ? RETORNO_POR_DEFECTO : ruta;
}

function esPantallaDeAcceso(ruta: string): boolean {
  return ruta === PANTALLA_ACCESO || ruta.startsWith(`${PANTALLA_ACCESO}/`);
}

export function rechazoSinSesion(): Response {
  return new Response(null, { status: ESTADO_HTTP.prohibido, headers: { ...SIN_GUARDAR, ...DEL_PORTAL_PRIVADO } });
}

export function respuestaSinSesion(peticion: Request): Response {
  const lectura = peticion.method === 'GET' || peticion.method === 'HEAD';
  if (!(lectura && esNavegacion(peticion))) {
    return rechazoSinSesion();
  }
  const pedida = new URL(peticion.url);
  const retorno = retornoValido(`${pedida.pathname}${pedida.search}`);
  return new Response(null, {
    status: ESTADO_HTTP.verOtra,
    headers: {
      ...SIN_GUARDAR,
      location: `${PANTALLA_ACCESO}?${new URLSearchParams({ [PARAMETRO_RETORNO]: retorno })}`,
    },
  });
}
