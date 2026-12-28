import { CLAVES_RAIZ } from '../firmas/claves-raiz.js';
import { FirmaRechazada } from '../firmas/firmas.js';
import { cuadraConElManifiesto, leerManifiesto } from '../firmas/manifiesto-firmado.js';
import { comprobarManifiestoNativo, verificadorNativo } from '../firmas/nativa.js';
import { camposDe, listaDe } from '../json.js';
import { compararPorCodigo } from '../orden.js';

export const MANIFIESTO = 'firmas/manifiesto.json';
export const FIRMA = 'firmas/manifiesto.firma.json';
export const DESCARGAS_A_LA_VEZ = 3;
const ESPERA_MAXIMA_MS = 30_000;
const DEL_MOTOR = /^(?:motor|paquete)\//;
const ORDEN = Object.freeze({ 'no-coincide': 0, 'no-disponible': 1, coincide: 2 });

/** @import { Verificador } from '../firmas/nativa.js' */

/**
 * @typedef {{ algoritmo: string, id: string, publica: string }} ClaveRaiz
 * @typedef {'coincide' | 'no-coincide' | 'no-disponible'} EstadoDelArchivo
 * @typedef {{ ruta: string, estado: EstadoDelArchivo }} ArchivoComprobado
 * @typedef {'comprobada' | 'sin-activar' | 'sin-comprobar' | 'no-valida'} EstadoDeLaFirma
 * @typedef {'verificado' | 'coinciden-sin-firma' | 'no-coinciden' | 'incompleto' | 'sin-manifiesto'
 *   | 'manifiesto-no-valido' | 'firma-no-valida'} Veredicto
 * @typedef {{ veredicto: Veredicto, firma: EstadoDeLaFirma, motivo: string | null, paquete: string | null,
 *   archivos: ArchivoComprobado[] }} Resultado
 * @typedef {(direccion: URL, opciones: RequestInit) => Promise<Response>} Pedir
 * @typedef {{ pedir: Pedir, raiz: URL, raices?: ClaveRaiz[],
 *   verificador?: Verificador, ahora?: Date }} Entorno
 */

/**
 * @param {Pedir} pedir
 * @param {URL} direccion
 * @returns {Promise<Uint8Array | null>}
 */
async function bytesDe(pedir, direccion) {
  /** @type {AbortSignal | undefined} */
  let senal;
  try {
    senal = AbortSignal.timeout(ESPERA_MAXIMA_MS);
    const respuesta = await pedir(direccion, { cache: 'no-store', signal: senal });
    return respuesta.ok ? new Uint8Array(await respuesta.arrayBuffer()) : null;
  } catch (error) {
    if (
      error instanceof TypeError ||
      (error instanceof DOMException &&
        (error.name === 'TimeoutError' || (error.name === 'AbortError' && senal?.aborted === true)))
    ) {
      return null;
    }
    throw error;
  }
}

/** @param {Uint8Array} bytes */
function leerFirma(bytes) {
  try {
    return /** @type {unknown} */ (JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  } catch {
    throw new FirmaRechazada('formato', 'La firma del manifiesto no es un JSON válido');
  }
}

/**
 * @template Valor
 * @param {() => Valor | Promise<Valor>} paso
 * @returns {Promise<{ valor: Valor } | { motivo: string }>}
 */
async function motivoSiFalla(paso) {
  try {
    return { valor: await paso() };
  } catch (error) {
    if (error instanceof FirmaRechazada) {
      return { motivo: error.motivo };
    }
    throw error;
  }
}

/**
 * @param {Uint8Array} bytes
 */
function manifiestoConArchivos(bytes) {
  const leido = leerManifiesto(bytes);
  if (!leido.archivos.size) {
    throw new FirmaRechazada('formato', 'El manifiesto no nombra ningún archivo');
  }
  const { sin_copia: lista } = camposDe(JSON.parse(new TextDecoder().decode(bytes)));
  return { ...leido, reservados: new Set(listaDe(lista)) };
}

/**
 * @param {ReadonlyMap<string, string>} archivos
 * @param {ReadonlySet<unknown>} reservados
 * @returns {ReadonlyMap<string, string>}
 */
function sinReservados(archivos, reservados) {
  return new Map([...archivos].filter(([ruta]) => !reservados.has(ruta)));
}

/**
 * @param {Required<Entorno>} entorno
 * @param {Uint8Array} bytes
 * @param {string} paquete
 * @returns {Promise<ReadonlyMap<string, string>>}
 */
async function archivosFirmados(entorno, bytes, paquete) {
  const { pedir, raiz, raices, verificador, ahora } = entorno;
  const bytesDeLaFirma = await bytesDe(pedir, new URL(FIRMA, raiz));
  if (!bytesDeLaFirma) {
    throw new FirmaRechazada('sin-firma', 'Falta la firma del manifiesto');
  }
  return comprobarManifiestoNativo(bytes, leerFirma(bytesDeLaFirma), { paquete, raices, ahora }, verificador);
}

/**
 * @param {Required<Entorno>} entorno
 * @param {ReadonlyMap<string, string>} archivos
 * @param {string} ruta
 * @returns {Promise<ArchivoComprobado>}
 */
async function comprobarArchivo(entorno, archivos, ruta) {
  const { pedir, raiz } = entorno;
  const bytes = await bytesDe(pedir, new URL(ruta, raiz));
  if (!bytes) {
    return { ruta, estado: 'no-disponible' };
  }
  try {
    cuadraConElManifiesto(archivos, ruta, bytes);
    return { ruta, estado: 'coincide' };
  } catch (error) {
    if (error instanceof FirmaRechazada) {
      return { ruta, estado: 'no-coincide' };
    }
    throw error;
  }
}

/**
 * @param {Required<Entorno>} entorno
 * @param {ReadonlyMap<string, string>} archivos
 * @returns {Promise<ArchivoComprobado[]>}
 */
async function comprobarArchivos(entorno, archivos) {
  const rutas = [...archivos.keys()];
  let siguiente = 0;
  /** @type {ArchivoComprobado[]} */
  const comprobados = [];
  const trabajar = async () => {
    while (siguiente < rutas.length) {
      const ruta = /** @type {string} */ (rutas[siguiente]);
      siguiente += 1;
      const comprobado = await comprobarArchivo(entorno, archivos, ruta);
      if (comprobado.estado !== 'no-disponible' || DEL_MOTOR.test(ruta)) {
        comprobados.push(comprobado);
      }
    }
  };
  await Promise.all(Array.from({ length: DESCARGAS_A_LA_VEZ }, trabajar));
  return comprobados.sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || compararPorCodigo(a.ruta, b.ruta));
}

/**
 * @param {EstadoDeLaFirma} firma
 * @param {ArchivoComprobado[]} archivos
 * @returns {Veredicto}
 */
function veredictoDe(firma, archivos) {
  if (archivos.some(({ estado }) => estado === 'no-coincide')) {
    return 'no-coinciden';
  }
  if (archivos.some(({ estado }) => estado === 'no-disponible')) {
    return 'incompleto';
  }
  return firma === 'comprobada' ? 'verificado' : 'coinciden-sin-firma';
}

/**
 * @param {Required<Entorno>} entorno
 * @param {EstadoDeLaFirma} firma
 * @param {string} paquete
 * @param {ReadonlyMap<string, string>} archivos
 * @returns {Promise<Resultado>}
 */
async function comparar(entorno, firma, paquete, archivos) {
  const comprobados = await comprobarArchivos(entorno, archivos);
  return { veredicto: veredictoDe(firma, comprobados), firma, motivo: null, paquete, archivos: comprobados };
}

/**
 * @param {Veredicto} veredicto
 * @param {EstadoDeLaFirma} firma
 * @param {string | null} [motivo]
 * @returns {Resultado}
 */
function sinComparar(veredicto, firma, motivo = null) {
  return { veredicto, firma, motivo, paquete: null, archivos: [] };
}

/**
 * @returns {Entorno}
 */
export function entornoDelNavegador() {
  return {
    pedir: (direccion, opciones) => {
      /** @type {typeof globalThis.navigator & { serviceWorker?: { controller?: unknown }, onLine?: boolean }} */
      const navegador = globalThis.navigator;
      if (!navegador.serviceWorker?.controller) {
        return globalThis.fetch(direccion, opciones);
      }
      return globalThis.fetch(direccion, {
        ...opciones,
        cache: navegador.onLine === false ? 'no-cache' : 'no-store',
        headers: { 'Cache-Control': 'no-cache, no-store, no-transform' },
        mode: 'same-origin',
        redirect: 'error',
      });
    },
    raiz: new URL('../../', import.meta.url),
  };
}

/**
 * @param {Entorno} entorno
 * @returns {Promise<Resultado>}
 */
export async function comprobarLoServido(entorno) {
  /** @type {Required<Entorno>} */
  const completo = { raices: CLAVES_RAIZ, verificador: verificadorNativo(), ahora: new Date(), ...entorno };
  const conRaiz = completo.raices.length > 0;
  /** @type {EstadoDeLaFirma} */
  const sinFirma = conRaiz ? 'sin-comprobar' : 'sin-activar';
  const bytes = await bytesDe(completo.pedir, new URL(MANIFIESTO, completo.raiz));
  if (!bytes) {
    return sinComparar('sin-manifiesto', sinFirma);
  }
  const leido = await motivoSiFalla(() => manifiestoConArchivos(bytes));
  if ('motivo' in leido) {
    return sinComparar('manifiesto-no-valido', sinFirma, leido.motivo);
  }
  const { paquete, archivos, reservados } = leido.valor;
  if (!conRaiz) {
    return comparar(completo, 'sin-activar', paquete, sinReservados(archivos, reservados));
  }
  const firmados = await motivoSiFalla(() => archivosFirmados(completo, bytes, paquete));
  if ('motivo' in firmados) {
    return sinComparar('firma-no-valida', 'no-valida', firmados.motivo);
  }
  return comparar(completo, 'comprobada', paquete, sinReservados(firmados.valor, reservados));
}
