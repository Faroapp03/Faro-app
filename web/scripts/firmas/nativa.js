import { ALGORITMOS, FirmaRechazada, firmasDelSobre, verificarConNoble } from './firmas.js';
import { cadenaDelManifiesto, OPCIONES_DEL_MANIFIESTO } from './manifiesto-firmado.js';

/**
 * @import { AlgoritmoNativo, Esperado, FirmaAComprobar } from './firmas.js'
 * @import { OpcionesDelManifiesto, SobreAComprobar } from './manifiesto-firmado.js'
 */

/**
 * @typedef {'nativa' | 'noble'} Implementacion
 * @typedef {{ verificar: (algoritmo: string, firma: Uint8Array, mensaje: Uint8Array, publica: Uint8Array)
 *   => Promise<boolean>, implementaciones: ReadonlyMap<string, Implementacion> }} Verificador
 * @typedef {{ importKey: (formato: string, clave: Uint8Array<ArrayBuffer>, algoritmo: { name: string },
 *   extraible: boolean, usos: string[]) => Promise<CryptoKey>, verify: (algoritmo: { name: string },
 *   clave: CryptoKey, firma: Uint8Array<ArrayBuffer>, mensaje: Uint8Array<ArrayBuffer>) => Promise<boolean> }} SubtleParaFirmas
 */

/** @type {readonly string[]} */
const OPERACIONES = Object.freeze(['importKey', 'verify']);

/**
 * @param {unknown} error
 */
function esFaltaDeSoporte(error) {
  return (error instanceof DOMException && error.name === 'NotSupportedError') || error instanceof TypeError;
}

/**
 * @param {string} nombre
 * @returns {boolean | null}
 */
function segunSupports(nombre) {
  /** @type {unknown} */
  const claseSubtle = globalThis.SubtleCrypto;
  if (typeof claseSubtle !== 'function' || !('supports' in claseSubtle)) {
    return null;
  }
  const consulta = claseSubtle.supports;
  if (typeof consulta !== 'function') {
    return null;
  }
  return OPERACIONES.every((operacion) => consulta.call(claseSubtle, operacion, { name: nombre }) === true);
}

/**
 * @param {Uint8Array} bytes
 * @returns {Uint8Array<ArrayBuffer>}
 */
function copia(bytes) {
  return new Uint8Array(bytes);
}

/**
 * @param {SubtleCrypto | null | undefined} [subtle]
 * @returns {Verificador}
 */
export function verificadorNativo(subtle = globalThis.crypto?.subtle ?? null) {
  /** @type {Map<string, Implementacion>} */
  const implementaciones = new Map();
  const nativa = /** @type {SubtleParaFirmas | null | undefined} */ (/** @type {unknown} */ (subtle));

  /**
   * @param {SubtleParaFirmas} webCrypto
   * @param {AlgoritmoNativo} nativo
   * @param {Uint8Array} mensaje
   * @param {FirmaAComprobar} aComprobar
   * @returns {Promise<boolean | null>}
   */
  async function conWebCrypto(webCrypto, nativo, mensaje, { algoritmo: id, firma, publica }) {
    const decidida = implementaciones.get(id) === 'nativa';
    if (!decidida && segunSupports(nativo.nombre) === false) {
      return null;
    }
    const algoritmo = { name: nativo.nombre };
    try {
      const clave = await webCrypto.importKey(nativo.formatoDeClave, copia(publica), algoritmo, false, ['verify']);
      return (await webCrypto.verify(algoritmo, clave, copia(firma), copia(mensaje))) === true;
    } catch (error) {
      return !decidida && esFaltaDeSoporte(error) ? null : false;
    }
  }

  return {
    implementaciones,
    async verificar(algoritmo, firma, mensaje, publica) {
      const admitido = Object.hasOwn(ALGORITMOS, algoritmo) ? ALGORITMOS[algoritmo] : undefined;
      if (!admitido) {
        throw new FirmaRechazada('combinacion', `El algoritmo ${algoritmo} no es de ninguna combinación de Faro`);
      }
      const { nativo } = admitido;
      if (nativa && nativo && implementaciones.get(algoritmo) !== 'noble') {
        const resultado = await conWebCrypto(nativa, nativo, mensaje, { algoritmo, firma, publica });
        if (resultado !== null) {
          implementaciones.set(algoritmo, 'nativa');
          return resultado;
        }
      }
      implementaciones.set(algoritmo, 'noble');
      return verificarConNoble(algoritmo, firma, mensaje, publica);
    },
  };
}

/**
 * @param {unknown} sobre
 * @param {Esperado} esperado
 * @param {Verificador} [verificador]
 * @returns {Promise<Uint8Array>}
 */
export async function comprobarSobreNativo(sobre, esperado, verificador = verificadorNativo()) {
  const { bytes, mensaje, firmas } = firmasDelSobre(sobre, esperado);
  for (const { algoritmo, firma, publica } of firmas) {
    if (!(await verificador.verificar(algoritmo, firma, mensaje, publica))) {
      throw new FirmaRechazada('firma-no-valida', `La firma ${algoritmo} no corresponde a lo firmado`);
    }
  }
  return bytes;
}

/**
 * @param {Uint8Array} bytes
 * @param {unknown} firma
 * @param {OpcionesDelManifiesto} esperado
 * @param {Verificador} [verificador]
 * @returns {Promise<ReadonlyMap<string, string>>}
 */
export async function comprobarManifiestoNativo(bytes, firma, esperado, verificador = verificadorNativo()) {
  const pasos = cadenaDelManifiesto(bytes, firma, { ...OPCIONES_DEL_MANIFIESTO(), ...esperado });
  let paso = pasos.next();
  while (paso.done !== true) {
    /** @type {SobreAComprobar} */
    const { sobre, esperado: delSobre } = paso.value;
    paso = pasos.next(await comprobarSobreNativo(sobre, delSobre, verificador));
  }
  return paso.value;
}
