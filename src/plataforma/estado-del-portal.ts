import { ESTADO_HTTP } from '../comun/estados-http.ts';

export const RUTA_ESTADO_DEL_PORTAL = '/acceso-web/estado';

export const CUERPO_SIN_PORTAL = '{"portal":false}';

export const CABECERAS_SIN_PORTAL: Readonly<Record<string, string>> = Object.freeze({
  'cache-control': 'no-store',
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
});

export function respuestaSinPortalEn(url: URL, metodo: string): Response | null {
  return url.pathname === RUTA_ESTADO_DEL_PORTAL ? respuestaSinPortal(metodo) : null;
}

export function respuestaSinPortal(metodo: string): Response {
  if (metodo !== 'GET' && metodo !== 'HEAD') {
    return new Response(null, {
      status: ESTADO_HTTP.metodoNoAdmitido,
      headers: { allow: 'GET, HEAD', 'cache-control': 'no-store' },
    });
  }
  return new Response(metodo === 'HEAD' ? null : CUERPO_SIN_PORTAL, {
    status: ESTADO_HTTP.correcto,
    headers: CABECERAS_SIN_PORTAL,
  });
}
