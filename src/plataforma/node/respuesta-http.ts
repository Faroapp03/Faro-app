import { Readable } from 'node:stream';

export async function materializarRespuesta(respuesta: Response, cancelacion: AbortSignal): Promise<Buffer> {
  if (!respuesta.body) {
    return Buffer.alloc(0);
  }
  const lectura = Readable.fromWeb(respuesta.body as import('node:stream/web').ReadableStream, { signal: cancelacion });
  const trozos: Buffer[] = [];
  for await (const trozo of lectura) {
    if (!Buffer.isBuffer(trozo)) {
      throw new TypeError('La respuesta HTTP debe contener bytes');
    }
    trozos.push(trozo);
  }
  return Buffer.concat(trozos);
}
