import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';
import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { CUERPO_SIN_PORTAL, RUTA_ESTADO_DEL_PORTAL, respuestaSinPortal } from '../estado-del-portal.ts';

export function servirSinPortal(
  destino: URL,
  { req, res }: { req: IncomingMessage; res: ServerResponse },
  cabeceras: OutgoingHttpHeaders,
): boolean {
  if (destino.pathname !== RUTA_ESTADO_DEL_PORTAL) {
    return false;
  }
  const respuesta = respuestaSinPortal(req.method ?? 'GET');
  res.writeHead(respuesta.status, { ...cabeceras, ...Object.fromEntries(respuesta.headers) });
  res.end(respuesta.status === ESTADO_HTTP.correcto && req.method !== 'HEAD' ? CUERPO_SIN_PORTAL : undefined);
  return true;
}
