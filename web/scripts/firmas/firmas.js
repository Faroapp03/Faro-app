import { ed25519 } from '../../terceros/noble/curves/ed25519.js';
import { sha256 } from '../../terceros/noble/hashes/sha2.js';
import { ml_dsa65 } from '../../terceros/noble/post-quantum/ml-dsa.js';
import { slh_dsa_shake_192s } from '../../terceros/noble/post-quantum/slh-dsa.js';
import { camposDe } from '../json.js';
import { bytesDeBase64, mensajeAFirmar } from './sobre-dsse.js';

export { aBase64, mensajeAFirmar, TIPOS } from './sobre-dsse.js';

/**
 * @typedef {(firma: Uint8Array, mensaje: Uint8Array, publica: Uint8Array) => boolean} Verificar
 * @typedef {{ nombre: string, formatoDeClave: 'raw' | 'raw-public' }} AlgoritmoNativo
 * @typedef {{ norma: string, bytesDeLaClave: number, bytesDeLaFirma: number, verificar: Verificar,
 *   nativo: AlgoritmoNativo | null }} Algoritmo
 * @typedef {{ algoritmo: string, id: string, publica: Uint8Array }} ClavePublica
 * @typedef {{ algoritmo: string, clave: string, firma: string }} FirmaDelSobre
 * @typedef {{ tipo: string, contenido: string, firmas: FirmaDelSobre[] }} Sobre
 * @typedef {{ algoritmo: string, firma: Uint8Array, publica: Uint8Array }} FirmaAComprobar
 * @typedef {{ tipo: string, combinacion: readonly string[], claves: ClavePublica[] }} Esperado
 */

export const ALGORITMOS = Object.freeze(
  /** @type {Record<string, Algoritmo>} */ ({
    ed25519: {
      norma: 'RFC 8032',
      bytesDeLaClave: 32,
      bytesDeLaFirma: 64,
      verificar: (firma, mensaje, publica) => ed25519.verify(firma, mensaje, publica, { zip215: false }),
      nativo: { nombre: 'Ed25519', formatoDeClave: 'raw' },
    },
    'ml-dsa-65': {
      norma: 'FIPS 204',
      bytesDeLaClave: 1952,
      bytesDeLaFirma: 3309,
      verificar: (firma, mensaje, publica) => ml_dsa65.verify(firma, mensaje, publica),
      nativo: { nombre: 'ML-DSA-65', formatoDeClave: 'raw-public' },
    },
    'slh-dsa-shake-192s': {
      norma: 'FIPS 205',
      bytesDeLaClave: 48,
      bytesDeLaFirma: 16224,
      verificar: (firma, mensaje, publica) => slh_dsa_shake_192s.verify(firma, mensaje, publica),
      nativo: null,
    },
  }),
);

export const COMBINACIONES = Object.freeze({
  raiz: Object.freeze(['ed25519', 'slh-dsa-shake-192s']),
  diaria: Object.freeze(['ed25519', 'ml-dsa-65']),
});

export class FirmaRechazada extends Error {
  /** @param {string} motivo @param {string} mensaje */
  constructor(motivo, mensaje) {
    super(mensaje);
    this.name = 'FirmaRechazada';
    this.motivo = motivo;
  }
}

/**
 * @param {string} id
 * @returns {Algoritmo}
 */
function algoritmoDe(id) {
  const algoritmo = Object.hasOwn(ALGORITMOS, id) ? ALGORITMOS[id] : undefined;
  if (!algoritmo) {
    throw new FirmaRechazada('combinacion', `El algoritmo ${id} no es de ninguna combinación de Faro`);
  }
  return algoritmo;
}

const BASE_HEXADECIMAL = 16;
const CIFRAS_HEXADECIMALES_POR_BYTE = 2;

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function hexadecimal(bytes) {
  return Array.from(bytes, (byte) => byte.toString(BASE_HEXADECIMAL).padStart(CIFRAS_HEXADECIMALES_POR_BYTE, '0')).join(
    '',
  );
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function huella(bytes) {
  return hexadecimal(sha256(bytes));
}

/**
 * @param {Uint8Array} publica
 * @returns {string}
 */
export function idDeLaClave(publica) {
  return huella(publica);
}

/**
 * @param {unknown} codificado
 * @returns {Uint8Array}
 */
export function desdeBase64(codificado) {
  const bytes = bytesDeBase64(codificado);
  if (!bytes) {
    throw new FirmaRechazada('formato', 'La firma no está en base64');
  }
  return bytes;
}

/**
 * @param {unknown} sobre
 * @param {Esperado} esperado
 * @returns {{ bytes: Uint8Array, mensaje: Uint8Array, firmas: FirmaAComprobar[] }}
 */
export function firmasDelSobre(sobre, { tipo, combinacion, claves }) {
  const { tipo: tipoDelSobre, contenido, firmas } = camposDe(sobre);
  if (tipoDelSobre !== tipo) {
    throw new FirmaRechazada('tipo', `Se esperaba una firma de ${tipo}`);
  }
  if (!Array.isArray(firmas)) {
    throw new FirmaRechazada('formato', 'El sobre no trae firmas');
  }
  /** @type {readonly unknown[]} */
  const delSobre = firmas;
  const algoritmos = delSobre.map((firma) => camposDe(firma).algoritmo);
  const exactos = algoritmos.length === combinacion.length && combinacion.every((id) => algoritmos.includes(id));
  if (!exactos) {
    throw new FirmaRechazada('combinacion', `Hacen falta las firmas ${combinacion.join(' y ')}, y solo esas`);
  }
  const bytes = desdeBase64(contenido);
  const aComprobar = delSobre.map((entrada) => {
    const { algoritmo, clave, firma } = camposDe(entrada);
    const deConfianza = claves.find((publica) => publica.algoritmo === algoritmo && publica.id === clave);
    if (!deConfianza) {
      throw new FirmaRechazada('clave-desconocida', `La firma ${algoritmo} es de una clave desconocida`);
    }
    const { bytesDeLaFirma, bytesDeLaClave } = algoritmoDe(deConfianza.algoritmo);
    const bytesDeFirma = desdeBase64(firma);
    if (bytesDeFirma.length !== bytesDeLaFirma || deConfianza.publica.length !== bytesDeLaClave) {
      throw new FirmaRechazada('firma-no-valida', `La firma ${algoritmo} no corresponde a lo firmado`);
    }
    return { algoritmo: deConfianza.algoritmo, firma: bytesDeFirma, publica: deConfianza.publica };
  });
  return { bytes, mensaje: mensajeAFirmar(tipo, bytes), firmas: aComprobar };
}

/**
 * @param {unknown} sobre
 * @param {Esperado} esperado
 * @returns {Uint8Array}
 */
export function comprobarSobre(sobre, esperado) {
  const { bytes, mensaje, firmas } = firmasDelSobre(sobre, esperado);
  for (const { algoritmo, firma, publica } of firmas) {
    if (!verificarConNoble(algoritmo, firma, mensaje, publica)) {
      throw new FirmaRechazada('firma-no-valida', `La firma ${algoritmo} no corresponde a lo firmado`);
    }
  }
  return bytes;
}

/**
 * @param {string} algoritmo
 * @param {Uint8Array} firma
 * @param {Uint8Array} mensaje
 * @param {Uint8Array} publica
 * @returns {boolean}
 */
export function verificarConNoble(algoritmo, firma, mensaje, publica) {
  try {
    return algoritmoDe(algoritmo).verificar(firma, mensaje, publica) === true;
  } catch {
    return false;
  }
}

/**
 * @param {unknown} lista
 * @param {readonly string[]} combinacion
 * @returns {ClavePublica[]}
 */
export function clavesPublicas(lista, combinacion) {
  if (!Array.isArray(lista) || lista.length !== combinacion.length) {
    throw new FirmaRechazada('formato', `Hacen falta las claves ${combinacion.join(' y ')}`);
  }
  /** @type {readonly unknown[]} */
  const candidatas = lista;
  return combinacion.map((algoritmo) => {
    const clave = camposDe(candidatas.find((candidata) => camposDe(candidata).algoritmo === algoritmo));
    const publica = desdeBase64(clave.publica);
    const id = idDeLaClave(publica);
    if (publica.length !== algoritmoDe(algoritmo).bytesDeLaClave || clave.id !== id) {
      throw new FirmaRechazada('formato', `La clave ${algoritmo} no es válida`);
    }
    return { algoritmo, id, publica };
  });
}
