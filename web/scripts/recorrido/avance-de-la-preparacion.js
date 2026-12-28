export const PORCENTAJE_DE_LA_COPIA = 80;
/**
 * @type {Readonly<Record<string, number>>}
 */
const PESO_DE_CADA_FASE = Object.freeze({
  comprobado: 0.05,
  motor: 0.15,
  datos: 0.4,
  clasificador: 0.1,
  vectores: 0.05,
  listo: 0.25,
});
export const CIEN = 100;
const CUARTOS = 4;
const UMBRALES_ANUNCIADOS = Object.freeze(
  Array.from({ length: CUARTOS }, (_, cuarto) => ((cuarto + 1) * CIEN) / CUARTOS),
);

/**
 * @typedef {{ archivos: number | null, guardados: number | null, bytes?: number | null,
 *   bytesTotales?: number | null, exacto?: boolean, completo: boolean,
 *   primerAnalisis?: { archivos: number, guardados: number, bytes: number | null, bytesTotales: number | null,
 *     bytesRecibidos?: number } | null }} CopiaContada
 * @typedef {{ copia: CopiaContada | null, fases: ReadonlySet<string>, reintentando?: boolean, listo: boolean,
 *   copiaDetenida?: boolean }} Preparacion
 */
const BYTES_POR_MB = 1_000_000;

/**
 * @param {CopiaContada} copia
 * @returns {{ archivos: number | null, guardados: number | null, bytes?: number | null, bytesTotales?: number | null }}
 */
function loQueSeEspera(copia) {
  return copia.primerAnalisis ?? copia;
}

/**
 * @param {Preparacion} preparacion
 * @returns {number | null}
 */
export function copiaHecha({ copia, fases, listo }) {
  if (listo || fases.size > 0 || copia?.completo) {
    return 1;
  }
  const esperada = copia ? loQueSeEspera(copia) : null;
  if (esperada?.bytesTotales && typeof esperada.bytes === 'number') {
    return Math.min(esperada.bytes / esperada.bytesTotales, 1);
  }
  if (esperada?.archivos && esperada.guardados !== null) {
    return Math.min(esperada.guardados / esperada.archivos, 1);
  }
  return null;
}

/** @param {Preparacion} estado */
export function descargaRecibida(estado) {
  const primerAnalisis = estado.copia?.primerAnalisis;
  if (primerAnalisis?.bytesTotales && primerAnalisis.bytesRecibidos !== undefined) {
    return primerAnalisis.bytesRecibidos / primerAnalisis.bytesTotales;
  }
  return copiaHecha(estado);
}

/**
 * @param {Preparacion} preparacion
 * @param {{ conLaCopia?: boolean }} [opciones]
 * @returns {number | null}
 */
export function porcentajeDeLaPreparacion(preparacion, { conLaCopia = false } = {}) {
  if (preparacion.listo) {
    return !conLaCopia || preparacion.copia?.completo === true ? CIEN : CIEN - 1;
  }
  const copia = copiaHecha(preparacion);
  if (copia === null) {
    return null;
  }
  const motor = [...preparacion.fases].reduce((suma, fase) => suma + (PESO_DE_CADA_FASE[fase] ?? 0), 0);
  const recibida = descargaRecibida(preparacion) ?? 0;
  const total =
    PORCENTAJE_DE_LA_COPIA * Math.max(copia, recibida) + (CIEN - PORCENTAJE_DE_LA_COPIA) * Math.min(motor, 1);
  return Math.min(Math.floor(total + Number.EPSILON), CIEN - 1);
}

/**
 * @param {Preparacion} preparacion
 * @returns {{ tipo: 'megas', hechos: number, total: number } | { tipo: 'archivos', guardados: number, archivos:
 * number }
 *   | { tipo: 'motor' | 'datos' | 'ia' | 'reintento' | 'listo' }}
 */
export function queSeEstaHaciendo(preparacion) {
  const { copia, fases, listo } = preparacion;
  if (listo) {
    return { tipo: 'listo' };
  }
  if (preparacion.reintentando) {
    return { tipo: 'reintento' };
  }
  const copiando = (copiaHecha(preparacion) ?? 0) < 1;
  const esperada = copia ? loQueSeEspera(copia) : null;
  if (copiando && copia?.exacto && esperada?.bytesTotales && typeof esperada.bytes === 'number') {
    return {
      tipo: 'megas',
      hechos: Math.floor(esperada.bytes / BYTES_POR_MB),
      total: Math.round(esperada.bytesTotales / BYTES_POR_MB),
    };
  }
  if (copiando && esperada?.archivos && esperada.guardados !== null) {
    return { tipo: 'archivos', guardados: esperada.guardados, archivos: esperada.archivos };
  }
  if (!fases.has('motor')) {
    return { tipo: 'motor' };
  }
  return fases.has('datos') ? { tipo: 'ia' } : { tipo: 'datos' };
}

/**
 * @param {Preparacion} preparacion
 * @returns {'empezar' | 'lista' | 'detenida' | null}
 */
export function estadoDeLaCopia({ copia, listo, copiaDetenida = false }) {
  if (!listo) {
    return null;
  }
  if (copia?.completo === true) {
    return 'lista';
  }
  return copiaDetenida ? 'detenida' : 'empezar';
}

/**
 * @param {{ pedir: () => void, enLinea: () => boolean, alVolverLaRed: (pedir: () => void) => void }} entorno
 * @returns {() => 'al-instante' | 'al-volver-la-red' | 'detenida'}
 */
export function reintentosDeLaCopia({ pedir, enLinea, alVolverLaRed }) {
  /** @type {Set<string>} */
  const usadas = new Set();
  return () => {
    const causa = enLinea() ? 'al-instante' : 'al-volver-la-red';
    if (usadas.has(causa)) {
      return 'detenida';
    }
    usadas.add(causa);
    if (causa === 'al-instante') {
      pedir();
    } else {
      alVolverLaRed(pedir);
    }
    return causa;
  };
}

/**
 * @param {number} anterior
 * @param {number} actual
 * @returns {number | null}
 */
export function umbralPasado(anterior, actual) {
  const pasados = UMBRALES_ANUNCIADOS.filter((umbral) => anterior < umbral && umbral <= actual);
  return pasados.at(-1) ?? null;
}
