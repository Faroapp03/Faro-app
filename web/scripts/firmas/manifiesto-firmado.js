import { camposDe } from '../json.js';
import { MS_POR_SEGUNDO } from '../tiempo.js';
import { CLAVES_DIARIAS_RETIRADAS, CLAVES_RAIZ } from './claves-raiz.js';
import { COMBINACIONES, clavesPublicas, FirmaRechazada, huella, TIPOS } from './firmas.js';

export const FORMATO_DEL_MANIFIESTO = 1;

const MINUTOS_DE_TOLERANCIA = 5;
const SEGUNDOS_POR_MINUTO = 60;
export const TOLERANCIA_DEL_RELOJ_MS = MINUTOS_DE_TOLERANCIA * SEGUNDOS_POR_MINUTO * MS_POR_SEGUNDO;

const HUELLA = /^[0-9a-f]{64}$/;
const RUTA = /^(?:[a-z0-9_-]+\/)*(?!\.{1,2}$)[a-zA-Z0-9_.-]+$/;

const LECTOR_UTF8 = new TextDecoder('utf-8', { fatal: true });

/**
 * @param {Uint8Array} bytes
 * @param {string} que
 * @returns {unknown}
 */
function leerJson(bytes, que) {
  try {
    return JSON.parse(LECTOR_UTF8.decode(bytes));
  } catch {
    throw new FirmaRechazada('formato', `${que} no es un JSON válido`);
  }
}

/**
 * @param {unknown} valor
 * @param {string} campo
 * @returns {number}
 */
function fecha(valor, campo) {
  const milisegundos = typeof valor === 'string' ? Date.parse(valor) : Number.NaN;
  if (!Number.isFinite(milisegundos)) {
    throw new FirmaRechazada('formato', `Falta la fecha «${campo}»`);
  }
  return milisegundos;
}

/**
 * @param {unknown} desdeIso
 * @param {unknown} hastaIso
 * @param {number} ahora
 * @param {string} que
 * @returns {{ desde: number, hasta: number }}
 */
function vigencia(desdeIso, hastaIso, ahora, que) {
  const desde = fecha(desdeIso, `${que}: desde`);
  const hasta = fecha(hastaIso, `${que}: caduca`);
  if (desde >= hasta) {
    throw new FirmaRechazada('formato', `${que} caduca antes de empezar a valer`);
  }
  if (desde > ahora + TOLERANCIA_DEL_RELOJ_MS) {
    throw new FirmaRechazada(
      'fuera-de-vigencia',
      `${que} aún no vale: empieza el ${desdeIso} y el reloj de este dispositivo marca ${new Date(ahora).toISOString()}. ` +
        'Comprueba la fecha y la hora del dispositivo',
    );
  }
  if (ahora >= hasta) {
    throw new FirmaRechazada('caducada', `${que} caducó el ${hastaIso}`);
  }
  return { desde, hasta };
}

/**
 * @param {unknown} archivos
 * @returns {ReadonlyMap<string, string>}
 */
function archivosDe(archivos) {
  if (!archivos || typeof archivos !== 'object' || Array.isArray(archivos)) {
    throw new FirmaRechazada('formato', 'El manifiesto no trae archivos');
  }
  /** @type {Map<string, string>} */
  const mapa = new Map();
  for (const [ruta, sha256] of Object.entries(archivos)) {
    if (!RUTA.test(ruta) || typeof sha256 !== 'string' || !HUELLA.test(sha256)) {
      throw new FirmaRechazada('formato', `Entrada no válida en el manifiesto: ${ruta}`);
    }
    mapa.set(ruta, sha256);
  }
  return mapa;
}

/**
 * @param {unknown} declaracion
 * @param {{ bytes: Uint8Array, paquete: string, diaria: { desde: number, hasta: number }, ahora: number }} contexto
 */
function comprobarDeclaracion(declaracion, { bytes, paquete, diaria, ahora }) {
  const firmada = camposDe(declaracion);
  if (firmada.formato !== FORMATO_DEL_MANIFIESTO) {
    throw new FirmaRechazada('formato', 'Declaración desconocida');
  }
  const plazo = vigencia(firmada.firmada, firmada.caduca, ahora, 'La firma del manifiesto');
  if (plazo.desde < diaria.desde || plazo.hasta > diaria.hasta) {
    throw new FirmaRechazada('fuera-de-vigencia', 'El manifiesto se firmó fuera de la vigencia de la clave diaria');
  }
  if (firmada.paquete !== paquete) {
    throw new FirmaRechazada('otra-version', `El manifiesto es del paquete ${firmada.paquete}, no del ${paquete}`);
  }
  const nombrado = camposDe(firmada.manifiesto);
  if (bytes.length !== nombrado.bytes || huella(bytes) !== nombrado.sha256) {
    throw new FirmaRechazada('alterado', 'El manifiesto no es el que se firmó');
  }
}

/**
 * @param {Uint8Array} bytes
 * @param {number} ahora
 * @param {readonly string[]} retiradas
 * @returns {{ claves: import('./firmas.js').ClavePublica[], desde: number, hasta: number }}
 */
export function claveDiaria(bytes, ahora, retiradas) {
  const certificado = camposDe(leerJson(bytes, 'El certificado'));
  if (certificado.formato !== FORMATO_DEL_MANIFIESTO) {
    throw new FirmaRechazada('formato', 'Certificado desconocido');
  }
  const plazo = vigencia(certificado.valida_desde, certificado.caduca, ahora, 'La clave diaria');
  const claves = clavesPublicas(certificado.claves, COMBINACIONES.diaria);
  if (claves.some(({ id }) => retiradas.includes(id))) {
    throw new FirmaRechazada('retirada', 'La clave diaria de esta firma está retirada');
  }
  return { claves, ...plazo };
}

/**
 * @param {Uint8Array} bytes
 * @param {string} [paquete]
 * @returns {{ paquete: string, archivos: ReadonlyMap<string, string> }}
 */
export function leerManifiesto(bytes, paquete) {
  const manifiesto = camposDe(leerJson(bytes, 'El manifiesto'));
  const nombrado = manifiesto.paquete;
  const esperado = paquete ?? nombrado;
  if (manifiesto.formato !== FORMATO_DEL_MANIFIESTO || typeof nombrado !== 'string' || nombrado !== esperado) {
    throw new FirmaRechazada('otra-version', 'El manifiesto no es de este paquete');
  }
  return { paquete: nombrado, archivos: archivosDe(manifiesto.archivos) };
}

/**
 * @typedef {{ paquete: string, raices?: readonly Readonly<{ algoritmo: string, id: string, publica: string }>[],
 *   retiradas?: readonly string[], ahora?: Date }} OpcionesDelManifiesto
 * @typedef {{ sobre: unknown, esperado: import('./firmas.js').Esperado }} SobreAComprobar
 */

/**
 * @returns {Omit<Required<OpcionesDelManifiesto>, 'paquete'>}
 */
export function OPCIONES_DEL_MANIFIESTO() {
  return {
    raices: CLAVES_RAIZ,
    retiradas: CLAVES_DIARIAS_RETIRADAS,
    ahora: new Date(),
  };
}

/**
 * @param {Uint8Array} bytes
 * @param {unknown} firma
 * @param {Required<OpcionesDelManifiesto>} esperado
 * @returns {Generator<SobreAComprobar, ReadonlyMap<string, string>, Uint8Array>}
 */
export function* cadenaDelManifiesto(bytes, firma, { paquete, raices, retiradas, ahora }) {
  const { formato, certificado, declaracion } = camposDe(firma);
  if (formato !== FORMATO_DEL_MANIFIESTO) {
    throw new FirmaRechazada('formato', 'Formato de la firma desconocido');
  }
  const momento = ahora.getTime();
  if (!Number.isFinite(momento)) {
    throw new FirmaRechazada('formato', 'La fecha del dispositivo no es válida');
  }
  const raiz = raices.length === 0 ? [] : clavesPublicas(raices, COMBINACIONES.raiz);
  if (!raiz.length) {
    throw new FirmaRechazada('sin-raiz', 'Esta copia de Faro no lleva las claves de la raíz');
  }
  const bytesDelCertificado = yield {
    sobre: certificado,
    esperado: { tipo: TIPOS.certificado, combinacion: COMBINACIONES.raiz, claves: raiz },
  };
  const diaria = claveDiaria(bytesDelCertificado, momento, retiradas);
  const bytesDeLaDeclaracion = yield {
    sobre: declaracion,
    esperado: { tipo: TIPOS.manifiesto, combinacion: COMBINACIONES.diaria, claves: diaria.claves },
  };
  comprobarDeclaracion(leerJson(bytesDeLaDeclaracion, 'La declaración'), { bytes, paquete, diaria, ahora: momento });
  return leerManifiesto(bytes, paquete).archivos;
}

/**
 * @param {ReadonlyMap<string, string>} archivos
 * @param {string} ruta
 * @param {Uint8Array} bytes
 * @returns {void}
 */
export function cuadraConElManifiesto(archivos, ruta, bytes) {
  const esperada = archivos.get(ruta);
  if (!esperada) {
    throw new FirmaRechazada('alterado', `${ruta} no está en el manifiesto firmado`);
  }
  if (huella(bytes) !== esperada) {
    throw new FirmaRechazada('alterado', `${ruta} no es el que se firmó`);
  }
}
