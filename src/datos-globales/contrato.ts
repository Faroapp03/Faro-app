import { esBooleano, esNumero, esObjeto, esTexto } from '../comun/json.ts';

const PRIMER_ANIO = 1900;
const ULTIMO_ANIO = 2100;

/**
 * @typedef {{ es: string, ca: string }} EnDosIdiomas
 */

export interface EnDosIdiomas {
  es: string;
  ca: string;
}

/**
 * @typedef {{ definicion?: EnDosIdiomas, licencia?: string, comparable?: boolean,
 *   cobertura?: 'ue' | 'mundo' | 'cataluna' }} MetadatosOpcionales
 */
export interface MetadatosOpcionales {
  definicion?: EnDosIdiomas;
  licencia?: string;
  comparable?: boolean;
  cobertura?: 'ue' | 'mundo' | 'cataluna';
}

export class DatosGlobalesNoValidos extends Error {}

/**
 * @param {boolean} cumple
 * @param {string} donde
 * @returns {asserts cumple}
 */
export function exigir(cumple: boolean, donde: string): asserts cumple {
  if (!cumple) {
    throw new DatosGlobalesNoValidos(`datos-globales.json no cumple su contrato: ${donde}`);
  }
}

/**
 * @template {string} Valor
 * @param {readonly Valor[]} admitidos
 * @param {unknown} valor
 * @returns {valor is Valor}
 */
export function esUnoDe<Valor extends string>(admitidos: readonly Valor[], valor: unknown): valor is Valor {
  return admitidos.some((admitido) => admitido === valor);
}

/** @param {unknown} valor @returns {valor is string} */
export function esTextoLleno(valor: unknown): valor is string {
  return esTexto(valor) && valor.trim() !== '';
}

/** @param {unknown} valor @returns {valor is string | null} */
export function esTextoONulo(valor: unknown): valor is string | null {
  return valor === null || esTextoLleno(valor);
}

/** @param {unknown} valor @returns {valor is number} */
export function esAnio(valor: unknown): valor is number {
  return esNumero(valor) && Number.isInteger(valor) && valor >= PRIMER_ANIO && valor <= ULTIMO_ANIO;
}

/**
 * @param {unknown} valor
 * @returns {valor is string}
 */
export function esDireccionHttps(valor: unknown): valor is string {
  if (!esTexto(valor)) {
    return false;
  }
  try {
    return new URL(valor).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * @param {unknown} valor
 * @param {string} donde
 * @returns {EnDosIdiomas}
 */
export function enDosIdiomas(valor: unknown, donde: string): EnDosIdiomas {
  exigir(esObjeto(valor) && esTextoLleno(valor.es) && esTextoLleno(valor.ca), `${donde} sin castellano o catalán`);
  return Object.freeze({ es: valor.es, ca: valor.ca });
}

/**
 * @param {Record<string, unknown>} valor
 * @param {string} donde
 * @returns {MetadatosOpcionales}
 */
export function metadatosOpcionales(valor: Record<string, unknown>, donde: string): MetadatosOpcionales {
  const { licencia, comparable, cobertura, definicion } = valor;
  exigir(licencia === undefined || esTextoLleno(licencia), `${donde}.licencia`);
  exigir(comparable === undefined || esBooleano(comparable), `${donde}.comparable`);
  exigir(
    cobertura === undefined || esUnoDe(/** @type {const} */ (['ue', 'mundo', 'cataluna'] as const), cobertura),
    `${donde}.cobertura`,
  );
  return {
    ...(definicion === undefined ? {} : { definicion: enDosIdiomas(definicion, `${donde}.definicion`) }),
    ...(licencia === undefined ? {} : { licencia }),
    ...(comparable === undefined ? {} : { comparable }),
    ...(cobertura === undefined ? {} : { cobertura }),
  };
}
