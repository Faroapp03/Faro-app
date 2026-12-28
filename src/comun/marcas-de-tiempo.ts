export const MEDIDAS = Object.freeze({
  esperaDeLaCopia: 'faro:pagina:espera-de-la-copia',
  idaYVuelta: 'faro:pagina:ida-y-vuelta',
  paso: 'faro:pagina:paso',
  pensamiento: 'faro:pagina:pensamiento',
  sonda: 'faro:worker:sonda',
  firmas: 'faro:worker:firmas',
  importarMotor: 'faro:worker:importar-motor',
  crearMotor: 'faro:worker:crear-motor',
  comprobarLectura: 'faro:worker:comprobar-lectura',
  calculo: 'faro:worker:calculo',
  entrega: 'faro:worker:entrega',
  paquete: 'faro:datos:paquete',
  lectura: 'faro:datos:lectura',
  huella: 'faro:datos:huella',
  json: 'faro:datos:json',
  preparacion: 'faro:datos:preparacion',
  inicializacion: 'faro:motor:inicializacion',
  prepararExtra: 'faro:motor:preparar-extra',
  esperaDeLosExtras: 'faro:motor:espera-de-los-extras',
});

/** @typedef {(typeof MEDIDAS)[keyof typeof MEDIDAS]} Medida */
export type Medida = (typeof MEDIDAS)[keyof typeof MEDIDAS];

/**
 * @typedef {Readonly<Record<string, string | number>>} DetalleDeLaMedida
 */
export type DetalleDeLaMedida = Readonly<Record<string, string | number>>;

/**
 * @returns {number}
 */
export function inicioDelTramo(): number {
  return performance.now();
}

/**
 * @param {Medida} nombre
 * @param {number} inicio
 * @param {DetalleDeLaMedida} [detalle]
 * @returns {void}
 */
export function medirTramo(nombre: Medida, inicio: number, detalle?: DetalleDeLaMedida): void {
  performance.measure(nombre, { start: inicio, end: performance.now(), ...(detalle ? { detail: detalle } : {}) });
}
