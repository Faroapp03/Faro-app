import { MAX_CUERPO_BYTES } from '../seguridad/limites.ts';
import { SolicitudInvalida } from './errores.ts';

export interface PeticionLocal {
  readonly url: string;
  readonly method: string;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: string | null;
}

interface CotaLocal {
  readonly bytes: number;
  consumido: boolean;
}

const cotas = new WeakMap<Request, CotaLocal>();

export function crearPeticionLocal({ url, method, headers, body }: PeticionLocal): Request {
  if (body !== null && typeof body !== 'string') {
    throw new TypeError('el cuerpo local debe ser texto o null');
  }
  let bytes = body?.length ?? 0;
  if (body !== null && bytes <= MAX_CUERPO_BYTES) {
    bytes = new TextEncoder().encode(body).length;
  }
  const peticion = new Request(url, {
    method,
    headers: headers.map(([nombre, valor]) => [nombre, valor]),
    body: bytes > MAX_CUERPO_BYTES ? '' : body,
  });
  if (body !== null) {
    cotas.set(peticion, { bytes, consumido: false });
  }
  return peticion;
}

export function clonarPeticionConSenal(peticion: Request, signal: AbortSignal): Request {
  const cota = cotas.get(peticion);
  if (cota?.consumido) {
    throw new TypeError('el cuerpo ya se ha consumido');
  }
  const copia = new Request(peticion, { signal });
  if (cota) {
    cotas.set(copia, { bytes: cota.bytes, consumido: false });
    cota.consumido = true;
  }
  return copia;
}

export function leerCuerpoLocal(peticion: Request): Promise<string> | null {
  const cota = cotas.get(peticion);
  return cota && (!peticion.body || cota.bytes > MAX_CUERPO_BYTES) ? leerConCota(peticion, cota) : null;
}

async function leerConCota(peticion: Request, cota: CotaLocal): Promise<string> {
  const { signal } = peticion;
  signal.throwIfAborted();
  if (cota.consumido || peticion.bodyUsed) {
    throw new TypeError('el cuerpo ya se ha consumido');
  }
  cota.consumido = true;
  if (cota.bytes > MAX_CUERPO_BYTES) {
    throw new SolicitudInvalida('la petición es demasiado grande');
  }
  const retirada = Promise.withResolvers<never>();
  const cancelar = () => retirada.reject(signal.reason);
  signal.addEventListener('abort', cancelar, { once: true });
  try {
    signal.throwIfAborted();
    const texto = await Promise.race([peticion.text(), retirada.promise]);
    signal.throwIfAborted();
    return texto;
  } finally {
    signal.removeEventListener('abort', cancelar);
  }
}
