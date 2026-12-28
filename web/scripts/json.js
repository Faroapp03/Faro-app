/**
 * @template Campos
 * @typedef {{
 *   [Clave in Extract<keyof Campos, string | number> as undefined extends (Campos[Clave] extends
 *     ((valor: unknown) => valor is infer Forma) ? Forma : never) ? never : Clave]:
 *       Campos[Clave] extends ((valor: unknown) => valor is infer Forma) ? Forma : never
 * } & {
 *   [Clave in Extract<keyof Campos, string | number> as undefined extends (Campos[Clave] extends
 *     ((valor: unknown) => valor is infer Forma) ? Forma : never) ? Clave : never]?:
 *       Campos[Clave] extends ((valor: unknown) => valor is infer Forma) ? Forma : never
 * }} FormaDe
 */

/**
 * @param {unknown} valor
 * @returns {valor is Record<string, unknown>}
 */
function tieneCampos(valor) {
  return typeof valor === 'object' && valor !== null;
}

/**
 * @param {unknown} valor
 * @returns {valor is string}
 */
export function esTexto(valor) {
  return typeof valor === 'string';
}

/**
 * @param {unknown} valor
 * @returns {valor is number}
 */
export function esNumero(valor) {
  return typeof valor === 'number';
}

/**
 * @param {unknown} valor
 * @returns {valor is boolean}
 */
export function esBooleano(valor) {
  return typeof valor === 'boolean';
}

/**
 * @param {unknown} valor
 * @returns {valor is Record<string, unknown>}
 */
export function esObjeto(valor) {
  return tieneCampos(valor) && !Array.isArray(valor);
}

/**
 * @param {unknown} valor
 * @returns {Readonly<Record<string, unknown>>}
 */
export function camposDe(valor) {
  return tieneCampos(valor) ? valor : {};
}

/**
 * @param {unknown} valor
 * @returns {readonly unknown[]}
 */
export function listaDe(valor) {
  return Array.isArray(valor) ? valor : [];
}

/**
 * @param {unknown} valor
 * @returns {string}
 */
export function textoDe(valor) {
  return esTexto(valor) ? valor : '';
}

/**
 * @template Forma
 * @param {(valor: unknown) => valor is Forma} esForma
 * @returns {(valor: unknown) => valor is Forma[]}
 */
export function esListaDe(esForma) {
  return /** @param {unknown} valor @returns {valor is Forma[]} */ (valor) => {
    if (!Array.isArray(valor)) {
      return false;
    }
    for (const elemento of valor) {
      if (!esForma(elemento)) {
        return false;
      }
    }
    return true;
  };
}

/**
 * @template Forma
 * @param {(valor: unknown) => valor is Forma} esForma
 * @returns {(valor: unknown) => valor is Record<string, Forma>}
 */
export function esRegistroDe(esForma) {
  return /** @param {unknown} valor @returns {valor is Record<string, Forma>} */ (valor) =>
    esObjeto(valor) &&
    Object.getOwnPropertyNames(valor)
      .map((clave) => valor[clave])
      .every(esForma);
}

/**
 * @template Forma
 * @param {(valor: unknown) => valor is Forma} esForma
 * @returns {(valor: unknown) => valor is Forma | undefined}
 */
export function esOpcional(esForma) {
  return /** @param {unknown} valor @returns {valor is Forma | undefined} */ (valor) =>
    valor === undefined || esForma(valor);
}

/**
 * @template Forma
 * @param {(valor: unknown) => valor is Forma} esForma
 * @returns {(valor: unknown) => valor is Forma | null}
 */
export function esNuloO(esForma) {
  return /** @param {unknown} valor @returns {valor is Forma | null} */ (valor) => valor === null || esForma(valor);
}

/**
 * @template {Record<string, (valor: unknown) => valor is unknown>} Campos
 * @param {Campos} campos
 * @returns {(valor: unknown) => valor is FormaDe<Campos>}
 */
export function esFormaDe(campos) {
  return (
    /**
     * @param {unknown} valor
     * @returns {valor is FormaDe<Campos>}
     */
    (valor) =>
      esObjeto(valor) &&
      Object.entries(campos).every(([clave, esCampo]) =>
        esCampo(Object.hasOwn(valor, clave) ? valor[clave] : undefined),
      )
  );
}
