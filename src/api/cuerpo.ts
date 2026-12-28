import { cumple, type EsquemaDe } from '../comun/esquema.ts';
import { MAX_CUERPO_BYTES } from '../seguridad/limites.ts';
import { leerCuerpoLocal } from './cuerpo-local.ts';
import { SolicitudInvalida } from './errores.ts';

const DEMASIADO_GRANDE = 'la petición es demasiado grande';

function unirTrozos(trozos: readonly Uint8Array[], total: number): Uint8Array {
  const todo = new Uint8Array(total);
  let posicion = 0;
  for (const trozo of trozos) {
    todo.set(trozo, posicion);
    posicion += trozo.byteLength;
  }
  return todo;
}

function textoUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    throw new SolicitudInvalida('el cuerpo no es UTF-8 válido');
  }
}

export async function leerTextoLimitado(peticion: Request): Promise<string> {
  const local = leerCuerpoLocal(peticion);
  if (local !== null) {
    return local;
  }
  if (!peticion.body) {
    return '';
  }
  const lector = peticion.body.getReader();
  const { signal: senal } = peticion;
  const cancelar = () => {
    void lector.cancel(senal.reason).catch(() => undefined);
  };
  const trozos: Uint8Array[] = [];
  let leidos = 0;
  senal.addEventListener('abort', cancelar, { once: true });
  try {
    if (senal.aborted) {
      cancelar();
    }
    senal.throwIfAborted();
    for (;;) {
      const { done, value } = await lector.read();
      senal.throwIfAborted();
      if (done) {
        break;
      }
      leidos += value.byteLength;
      if (leidos > MAX_CUERPO_BYTES) {
        void lector.cancel().catch(() => undefined);
        throw new SolicitudInvalida(DEMASIADO_GRANDE);
      }
      trozos.push(value);
    }
    return textoUtf8(unirTrozos(trozos, leidos));
  } finally {
    senal.removeEventListener('abort', cancelar);
    lector.releaseLock();
  }
}

export async function leerCuerpoJson<T>(
  peticion: Request,
  esquema: EsquemaDe<T>,
  mensajeSiNoCumple: string,
): Promise<T> {
  const declarado = Number(peticion.headers.get('content-length'));
  if (declarado > MAX_CUERPO_BYTES) {
    throw new SolicitudInvalida(DEMASIADO_GRANDE);
  }
  const texto = await leerTextoLimitado(peticion);
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    throw new SolicitudInvalida('el cuerpo no es JSON');
  }
  if (!cumple(datos, esquema)) {
    throw new SolicitudInvalida(mensajeSiNoCumple);
  }
  return datos;
}
