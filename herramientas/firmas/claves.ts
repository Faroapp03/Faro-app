import { createPrivateKey, generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import {
  ALGORITMOS,
  aBase64,
  idDeLaClave,
  mensajeAFirmar,
  verificarConNoble,
} from '../../web/scripts/firmas/firmas.js';
import { bytesDeBase64 } from '../../web/scripts/firmas/sobre-dsse.js';
import { camposDe } from '../../web/scripts/json.js';

export interface ClavePublica {
  readonly algoritmo: string;
  readonly id: string;
  readonly publica: string;
}

export interface ClavePrivada {
  readonly algoritmo: string;
  readonly publica: string;
  readonly privada: string;
}

export interface Sobre {
  readonly tipo: string;
  readonly contenido: string;
  readonly firmas: readonly { readonly algoritmo: string; readonly clave: string; readonly firma: string }[];
}

export class ClavesInvalidas extends Error {
  override name = 'ClavesInvalidas';
}

const SONDA = new TextEncoder().encode('faro/firmas/sonda');

function parNuevo(algoritmo: string): { publicKey: KeyObject; privateKey: KeyObject } {
  switch (algoritmo) {
    case 'ed25519':
      return generateKeyPairSync('ed25519');
    case 'ml-dsa-65':
      return generateKeyPairSync('ml-dsa-65');
    case 'slh-dsa-shake-192s':
      return generateKeyPairSync('slh-dsa-shake-192s');
    default:
      throw new ClavesInvalidas(`El algoritmo ${algoritmo} no es de ninguna combinación de Faro`);
  }
}

function bytesDeLaPublica(algoritmo: string): number {
  const admitido = Object.hasOwn(ALGORITMOS, algoritmo) ? ALGORITMOS[algoritmo] : undefined;
  if (!admitido) {
    throw new ClavesInvalidas(`El algoritmo ${algoritmo} no es de ninguna combinación de Faro`);
  }
  return admitido.bytesDeLaClave;
}

function privadaDe({ algoritmo, privada }: ClavePrivada): KeyObject {
  const bytes = bytesDeBase64(privada);
  if (!bytes) {
    throw new ClavesInvalidas(`La privada ${algoritmo} no está en base64`);
  }
  let importada: KeyObject;
  try {
    importada = createPrivateKey({ key: Buffer.from(bytes), format: 'der', type: 'pkcs8' });
  } catch {
    throw new ClavesInvalidas(`La privada ${algoritmo} no es una clave PKCS #8`);
  }
  if (importada.asymmetricKeyType !== algoritmo) {
    throw new ClavesInvalidas(`La privada ${algoritmo} es de otro algoritmo`);
  }
  return importada;
}

export function comprobarClave(clave: ClavePrivada): void {
  const publica = bytesDeBase64(clave.publica);
  if (publica?.length !== bytesDeLaPublica(clave.algoritmo)) {
    throw new ClavesInvalidas(`La pública ${clave.algoritmo} no está en base64 o no tiene su tamaño`);
  }
  const firma = new Uint8Array(sign(null, SONDA, privadaDe(clave)));
  if (!verificarConNoble(clave.algoritmo, firma, SONDA, publica)) {
    throw new ClavesInvalidas(`La privada ${clave.algoritmo} no corresponde a su pública`);
  }
}

export function generarClaves(combinacion: readonly string[]): ClavePrivada[] {
  return combinacion.map((algoritmo) => {
    const bytes = bytesDeLaPublica(algoritmo);
    const { publicKey, privateKey } = parNuevo(algoritmo);
    const spki = publicKey.export({ format: 'der', type: 'spki' });
    const clave = {
      algoritmo,
      publica: aBase64(new Uint8Array(spki.subarray(spki.length - bytes))),
      privada: aBase64(new Uint8Array(privateKey.export({ format: 'der', type: 'pkcs8' }))),
    };
    comprobarClave(clave);
    return clave;
  });
}

export function publicasDe(
  claves: readonly { readonly algoritmo: string; readonly publica: string }[],
): ClavePublica[] {
  return claves.map(({ algoritmo, publica }) => {
    const bytes = bytesDeBase64(publica);
    if (!bytes) {
      throw new ClavesInvalidas(`La pública ${algoritmo} no está en base64`);
    }
    return { algoritmo, id: idDeLaClave(bytes), publica };
  });
}

export function leerClaves(valor: unknown, combinacion: readonly string[], que: string): ClavePrivada[] {
  const lista: readonly unknown[] = Array.isArray(valor) ? valor : [];
  const algoritmos = lista.map((clave) => camposDe(clave).algoritmo);
  if (lista.length !== combinacion.length || !combinacion.every((algoritmo) => algoritmos.includes(algoritmo))) {
    throw new ClavesInvalidas(`${que} necesita las claves ${combinacion.join(' y ')}, y solo esas`);
  }
  return combinacion.map((algoritmo) => {
    const { publica, privada } = camposDe(lista.find((clave) => camposDe(clave).algoritmo === algoritmo));
    if (typeof publica !== 'string' || typeof privada !== 'string') {
      throw new ClavesInvalidas(`${que}: a la clave ${algoritmo} le falta la pública o la privada`);
    }
    const clave = { algoritmo, publica, privada };
    comprobarClave(clave);
    return clave;
  });
}

export function firmar(tipo: string, contenido: Uint8Array, claves: readonly ClavePrivada[]): Sobre {
  const mensaje = mensajeAFirmar(tipo, contenido);
  const [...ids] = publicasDe(claves);
  return {
    tipo,
    contenido: aBase64(contenido),
    firmas: claves.map((clave, indice) => ({
      algoritmo: clave.algoritmo,
      clave: ids[indice]?.id ?? '',
      firma: aBase64(new Uint8Array(sign(null, mensaje, privadaDe(clave)))),
    })),
  };
}

export function contenidoFirmado(valor: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(valor));
}

export function fechaFirmada(fecha: Date): string {
  return fecha.toISOString().replace(/\.\d{3}Z$/u, 'Z');
}
