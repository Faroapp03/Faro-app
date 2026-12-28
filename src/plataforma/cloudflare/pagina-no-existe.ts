import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { conCabecerasWeb } from '../cabeceras-web.ts';
import { esCargaDePagina } from '../navegacion.ts';
import { PAGINA_NO_EXISTE, seSirveLaPaginaNoExiste } from '../pagina-no-existe.ts';

type LectorDeArchivos = { fetch(peticion: Request): Promise<Response> };

function noEncontradoSinCuerpo(): Response {
  return new Response(null, { status: ESTADO_HTTP.noEncontrado, headers: { 'cache-control': 'no-store' } });
}

export async function respuestaNoExiste(peticion: Request, archivos: LectorDeArchivos): Promise<Response> {
  if (!esCargaDePagina(peticion)) {
    return conCabecerasWeb(noEncontradoSinCuerpo());
  }
  const pagina = await archivos.fetch(
    new Request(new URL(PAGINA_NO_EXISTE, peticion.url), { signal: peticion.signal }),
  );
  if (!pagina.ok) {
    return conCabecerasWeb(noEncontradoSinCuerpo());
  }
  const cabeceras = new Headers({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  return conCabecerasWeb(
    new Response(pagina.body, { status: ESTADO_HTTP.noEncontrado, headers: cabeceras }),
    PAGINA_NO_EXISTE,
  );
}

export function esDireccionInexistente(peticion: Request, ruta: string, respuesta: Response): boolean {
  return (
    ruta === PAGINA_NO_EXISTE || seSirveLaPaginaNoExiste(peticion, ruta, respuesta.status !== ESTADO_HTTP.noEncontrado)
  );
}
