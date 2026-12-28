import { createReadStream, stat } from 'node:fs';
import type { OutgoingHttpHeaders, ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { ESTADO_HTTP } from '../../comun/estados-http.ts';

export type DeLaWeb = Readonly<Record<string, string>>;

const METODOS_DE_ARCHIVO = 'GET, HEAD';

export function responderTexto(res: ServerResponse, estado: number, texto: string, deLaWeb: DeLaWeb): void {
  res.writeHead(estado, { ...deLaWeb, 'content-type': 'text/plain; charset=utf-8' });
  res.end(texto);
}

interface Tramo {
  readonly inicio: number;
  readonly fin: number;
}

const UN_TRAMO = /^bytes=(\d*)-(\d*)$/;

export function tramoPedido(cabecera: string | undefined, tamano: number): Tramo | null | undefined {
  const partes = cabecera === undefined ? null : UN_TRAMO.exec(cabecera.trim());
  if (!partes) {
    return undefined;
  }
  const [, desde = '', hasta = ''] = partes;
  if (desde === '' && hasta === '') {
    return undefined;
  }
  if (desde === '') {
    const ultimos = Number(hasta);
    return ultimos === 0 || tamano === 0 ? null : { inicio: Math.max(tamano - ultimos, 0), fin: tamano - 1 };
  }
  const inicio = Number(desde);
  const fin = hasta === '' ? tamano - 1 : Math.min(Number(hasta), tamano - 1);
  if (hasta !== '' && Number(hasta) < inicio) {
    return undefined;
  }
  return inicio >= tamano ? null : { inicio, fin };
}

export function enviarArchivo(
  ruta: string,
  cabeceras: OutgoingHttpHeaders,
  res: ServerResponse,
  deLaWeb: DeLaWeb,
): void {
  if (res.req.method !== 'GET' && res.req.method !== 'HEAD') {
    responderTexto(res, ESTADO_HTTP.metodoNoAdmitido, 'Método no admitido', { ...deLaWeb, allow: METODOS_DE_ARCHIVO });
    return;
  }
  const alNoAbrir = (): void => responderTexto(res, ESTADO_HTTP.noEncontrado, 'No encontrado', deLaWeb);
  stat(ruta, (error, estado) => {
    if (error || !estado.isFile()) {
      alNoAbrir();
      return;
    }
    const tamano = estado.size;
    const tramo = tramoPedido(res.req.headers.range, tamano);
    if (tramo === null) {
      res.writeHead(ESTADO_HTTP.rangoNoSatisfacible, { ...deLaWeb, 'content-range': `bytes */${tamano}` });
      res.end();
      return;
    }
    const archivo = createReadStream(ruta, tramo ? { start: tramo.inicio, end: tramo.fin } : {});
    archivo.once('error', alNoAbrir);
    archivo.once('open', () => {
      archivo.off('error', alNoAbrir);
      const deLaParte = tramo
        ? {
            'content-range': `bytes ${tramo.inicio}-${tramo.fin}/${tamano}`,
            'content-length': tramo.fin - tramo.inicio + 1,
          }
        : { 'content-length': tamano };
      res.writeHead(tramo ? ESTADO_HTTP.contenidoParcial : ESTADO_HTTP.correcto, {
        ...cabeceras,
        'accept-ranges': 'bytes',
        ...deLaParte,
      });
      pipeline(archivo, res).catch(() => res.destroy());
    });
  });
}
