import { createReadStream } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import type { CabecerasDeLaWeb } from '../cabeceras-web.ts';
import { PAGINA_NO_EXISTE, seSirveLaPaginaNoExiste } from '../pagina-no-existe.ts';
import { responderTexto } from './envio-de-archivos.ts';

interface WebServida {
  readonly carpeta: string;
  readonly cabeceras: CabecerasDeLaWeb;
}

function cabecerasDe(req: IncomingMessage): Headers {
  const cabeceras = new Headers();
  for (const [nombre, valor] of Object.entries(req.headers)) {
    if (valor !== undefined) {
      cabeceras.set(nombre, Array.isArray(valor) ? valor.join(', ') : valor);
    }
  }
  return cabeceras;
}

export function recibeLaPaginaNoExiste(req: IncomingMessage, ruta: string, existe: boolean): boolean {
  return seSirveLaPaginaNoExiste({ method: req.method ?? 'GET', headers: cabecerasDe(req) }, ruta, existe);
}

export function enviarPaginaNoExiste(web: WebServida, res: ServerResponse): void {
  const archivo = createReadStream(join(web.carpeta, PAGINA_NO_EXISTE.slice(1)));
  const alNoAbrir = (): void => responderTexto(res, ESTADO_HTTP.noEncontrado, 'No encontrado', web.cabeceras.web);
  archivo.once('error', alNoAbrir);
  archivo.once('open', () => {
    archivo.off('error', alNoAbrir);
    res.writeHead(ESTADO_HTTP.noEncontrado, {
      ...web.cabeceras.paraRuta(PAGINA_NO_EXISTE),
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    });
    pipeline(archivo, res).catch(() => res.destroy());
  });
}
