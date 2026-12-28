import { aBase64Url, deBase64Url } from '../comun/base64url.js';
import { jsonCanonico, TextoJcsInvalido } from '../comun/jcs.ts';
import { esObjeto } from '../comun/json.ts';
import { MS_POR_DIA } from '../comun/tiempo.ts';

const BITS_POR_BYTE = 8;

const MIN_SECRETO_BYTES = 32;
const VIGENCIA_POR_DEFECTO_MS = MS_POR_DIA;
const HMAC_BASE64URL = /^[A-Za-z0-9_-]{43}$/;
const CADUCIDAD = /^\d{13}$/;
const KID_BYTES = 6;
const KID = /^[A-Za-z0-9_-]{8}$/;
const LONGITUDES_FIRMA = { kid: 8, caducidad: 13, hmac: 43, separadores: 2 } as const;
const LONGITUD_FIRMA =
  LONGITUDES_FIRMA.kid + LONGITUDES_FIRMA.caducidad + LONGITUDES_FIRMA.hmac + LONGITUDES_FIRMA.separadores;
const SUBCLAVE_BYTES = 32;
const SAL_HKDF = 'faro/firma/v1';
const INFO_KID = 'faro/firma/v1/kid';

const HMAC_SHA256 = { name: 'HMAC', hash: 'SHA-256' } as const;

const CODIFICADOR = new TextEncoder();

export type UsoDeFirma = 'estimaciones' | 'tokens-de-socios';

export interface Firmador {
  firmar(datos: unknown): Promise<string>;
  comprobar(datos: unknown, firma: unknown): Promise<boolean>;
}

export type SecretoDeFirma = string | CryptoKey;

export interface Subclave {
  kid: string;
  clave: CryptoKey;
}

export interface OpcionesDelFirmador {
  uso?: UsoDeFirma;
  anterior?: SecretoDeFirma | undefined;
}

function bytesDelHmac(codificado: string): Uint8Array<ArrayBuffer> | null {
  return HMAC_BASE64URL.test(codificado) ? deBase64Url(codificado) : null;
}

function hashDelAlgoritmo(algoritmo: CryptoKey['algorithm']): unknown {
  return 'hash' in algoritmo && esObjeto(algoritmo.hash) ? algoritmo.hash.name : undefined;
}

function esClaveHmac(clave: CryptoKey): boolean {
  return (
    clave.type === 'secret' &&
    clave.algorithm.name === 'HMAC' &&
    hashDelAlgoritmo(clave.algorithm) === 'SHA-256' &&
    clave.usages.includes('sign') &&
    clave.usages.includes('verify')
  );
}

function importarHmac(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', bytes, HMAC_SHA256, false, ['sign', 'verify']);
}

async function subclaveDelTexto(secreto: string, uso: UsoDeFirma): Promise<Subclave> {
  const bytes = CODIFICADOR.encode(secreto);
  if (bytes.length < MIN_SECRETO_BYTES) {
    throw new Error(`El secreto de firma debe tener al menos ${MIN_SECRETO_BYTES} bytes UTF-8`);
  }
  const base = await crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveBits']);
  const derivar = (info: string, longitud: number): Promise<ArrayBuffer> =>
    crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: CODIFICADOR.encode(SAL_HKDF), info: CODIFICADOR.encode(info) },
      base,
      longitud * BITS_POR_BYTE,
    );
  const clave = await importarHmac(await derivar(`${SAL_HKDF}/${uso}`, SUBCLAVE_BYTES));
  return { kid: aBase64Url(await derivar(INFO_KID, KID_BYTES)), clave };
}

async function subclaveDeLaClave(prk: CryptoKey, uso: UsoDeFirma): Promise<Subclave> {
  if (!esClaveHmac(prk)) {
    throw new Error('La clave de firma tiene que ser HMAC-SHA-256 y poder firmar y comprobar');
  }
  const expandir = async (info: string) =>
    new Uint8Array(await crypto.subtle.sign('HMAC', prk, CODIFICADOR.encode(`${info}\u0001`)));
  const clave = await importarHmac(await expandir(`${SAL_HKDF}/${uso}`));
  return { kid: aBase64Url((await expandir(INFO_KID)).slice(0, KID_BYTES)), clave };
}

function mensajeFirmado(caduca: number, datos: unknown): Uint8Array<ArrayBuffer> {
  return CODIFICADOR.encode(`${caduca}.${jsonCanonico(datos)}`);
}

function mensajeComprobable(caduca: number, datos: unknown): Uint8Array<ArrayBuffer> | null {
  try {
    return mensajeFirmado(caduca, datos);
  } catch (error) {
    if (error instanceof TextoJcsInvalido) {
      return null;
    }
    throw error;
  }
}

export function subclaveDe(secreto: SecretoDeFirma | undefined, uso: UsoDeFirma): Promise<Subclave> {
  if (typeof secreto === 'object') {
    return subclaveDeLaClave(secreto, uso);
  }
  return subclaveDelTexto(secreto ?? aBase64Url(crypto.getRandomValues(new Uint8Array(MIN_SECRETO_BYTES))), uso);
}

export async function crearFirmador(
  secreto?: SecretoDeFirma,
  vigenciaMs: number = VIGENCIA_POR_DEFECTO_MS,
  ahora: () => number = () => Date.now(),
  { uso = 'estimaciones', anterior }: OpcionesDelFirmador = {},
): Promise<Firmador> {
  const actual = await subclaveDe(secreto, uso);
  const aceptadas = new Map([[actual.kid, actual.clave]]);
  if (anterior !== undefined) {
    const vieja = await subclaveDe(anterior, uso);
    if (!aceptadas.has(vieja.kid)) {
      aceptadas.set(vieja.kid, vieja.clave);
    }
  }
  return {
    async firmar(datos) {
      const caduca = ahora() + vigenciaMs;
      const hmac = aBase64Url(await crypto.subtle.sign('HMAC', actual.clave, mensajeFirmado(caduca, datos)));
      return `${actual.kid}.${caduca}.${hmac}`;
    },
    async comprobar(datos, firma) {
      if (typeof firma !== 'string' || firma.length !== LONGITUD_FIRMA) {
        return false;
      }
      const [kid = '', caducidad = '', hmac, ...resto] = firma.split('.');
      const clave = KID.test(kid) ? aceptadas.get(kid) : undefined;
      const caduca = Number(caducidad);
      const mac = bytesDelHmac(hmac ?? '');
      if (resto.length > 0 || !clave || !CADUCIDAD.test(caducidad) || !mac || caduca < ahora()) {
        return false;
      }
      const contenido = mensajeComprobable(caduca, datos);
      if (!contenido) {
        return false;
      }
      return crypto.subtle.verify('HMAC', clave, mac, contenido);
    },
  };
}
