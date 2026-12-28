import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { CACHE_DEL_PAQUETE } from '../paquete-publicado.ts';

export interface ActivoPublico {
  readonly archivo: string;
  readonly tipo: string;
  readonly sha256: string;
}

export const HUELLA_FOTOGRAFIA_PORTADA = 'e49d4a55f350ce610ca09851466f0ddeb9b1b9e862057d2fa35e8728c777d6b3';

export const FOTOGRAFIA_PORTADA: ActivoPublico = Object.freeze({
  archivo: 'imagenes/fotografias/faro-penmon.webp',
  tipo: 'image/webp',
  sha256: HUELLA_FOTOGRAFIA_PORTADA,
});

export const ACTIVOS_PUBLICOS: readonly ActivoPublico[] = Object.freeze([FOTOGRAFIA_PORTADA]);

const CARPETA_PUBLICA = '/publico/';
const CIFRAS_EN_EL_NOMBRE = 16;

export function rutaDeActivo(activo: ActivoPublico): string {
  const nombre = activo.archivo.slice(activo.archivo.lastIndexOf('/') + 1);
  const punto = nombre.lastIndexOf('.');
  return `${CARPETA_PUBLICA}${nombre.slice(0, punto)}-${activo.sha256.slice(0, CIFRAS_EN_EL_NOMBRE)}${nombre.slice(punto)}`;
}

const POR_RUTA: ReadonlyMap<string, ActivoPublico> = new Map(
  ACTIVOS_PUBLICOS.map((activo) => [rutaDeActivo(activo), activo]),
);

export function activoDeRuta(ruta: string): ActivoPublico | undefined {
  return POR_RUTA.get(ruta);
}

export interface AlmacenDeArchivos {
  fetch(peticion: Request): Promise<Response>;
}

function noDisponible(): Response {
  return new Response(null, { status: ESTADO_HTTP.noDisponible, headers: { 'cache-control': 'no-store' } });
}

const BASE_HEXADECIMAL = 16;
const CIFRAS_POR_BYTE = 2;

function hexadecimal(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(BASE_HEXADECIMAL).padStart(CIFRAS_POR_BYTE, '0'),
  ).join('');
}

async function bytesComprobados(
  peticion: Request,
  activo: ActivoPublico,
  almacen: AlmacenDeArchivos,
): Promise<ArrayBuffer | null> {
  const archivo = await almacen.fetch(new Request(new URL(`/${activo.archivo}`, peticion.url), { method: 'GET' }));
  if (archivo.status !== ESTADO_HTTP.correcto) {
    await archivo.body?.cancel();
    return null;
  }
  const bytes = await archivo.arrayBuffer();
  return hexadecimal(await crypto.subtle.digest('SHA-256', bytes)) === activo.sha256 ? bytes : null;
}

export async function responderActivoPublico(
  peticion: Request,
  activo: ActivoPublico,
  almacen: AlmacenDeArchivos | undefined,
): Promise<Response> {
  if (!almacen) {
    return noDisponible();
  }
  let bytes: ArrayBuffer | null;
  try {
    bytes = await bytesComprobados(peticion, activo, almacen);
  } catch {
    console.error('Faro: el activo público no está disponible.', { activo: rutaDeActivo(activo) });
    return noDisponible();
  }
  if (!bytes) {
    return noDisponible();
  }
  return new Response(peticion.method === 'HEAD' ? null : bytes, {
    headers: { 'content-type': activo.tipo, 'cache-control': CACHE_DEL_PAQUETE },
  });
}
