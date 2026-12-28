export type Guarda<Forma> = (valor: unknown) => valor is Forma;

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
type FormaDe<Campos> = {
  [Clave in Extract<keyof Campos, string | number> as undefined extends (
    Campos[Clave] extends Guarda<infer Forma>
      ? Forma
      : never
  )
    ? never
    : Clave]: Campos[Clave] extends Guarda<infer Forma> ? Forma : never;
} & {
  [Clave in Extract<keyof Campos, string | number> as undefined extends (
    Campos[Clave] extends Guarda<infer Forma>
      ? Forma
      : never
  )
    ? Clave
    : never]?: Campos[Clave] extends Guarda<infer Forma> ? Forma : never;
};

/**
 * @param {unknown} valor
 * @returns {valor is Record<string, unknown>}
 */
function tieneCampos(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null;
}

/**
 * @param {unknown} valor
 * @returns {valor is string}
 */
export function esTexto(valor: unknown): valor is string {
  return typeof valor === 'string';
}

/**
 * @param {unknown} valor
 * @returns {valor is number}
 */
export function esNumero(valor: unknown): valor is number {
  return typeof valor === 'number';
}

/**
 * @param {unknown} valor
 * @returns {valor is boolean}
 */
export function esBooleano(valor: unknown): valor is boolean {
  return typeof valor === 'boolean';
}

/**
 * @param {unknown} valor
 * @returns {valor is Record<string, unknown>}
 */
export function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return tieneCampos(valor) && !Array.isArray(valor);
}

/**
 * @param {unknown} valor
 * @returns {Readonly<Record<string, unknown>>}
 */
export function camposDe(valor: unknown): Readonly<Record<string, unknown>> {
  return tieneCampos(valor) ? valor : {};
}

/**
 * @param {unknown} valor
 * @returns {readonly unknown[]}
 */
export function listaDe(valor: unknown): readonly unknown[] {
  return Array.isArray(valor) ? valor : [];
}

/**
 * @param {unknown} valor
 * @returns {string}
 */
export function textoDe(valor: unknown): string {
  return esTexto(valor) ? valor : '';
}

/**
 * @template Forma
 * @param {(valor: unknown) => valor is Forma} esForma
 * @returns {(valor: unknown) => valor is Forma[]}
 */
export function esListaDe<Forma>(esForma: Guarda<Forma>): Guarda<Forma[]> {
  return /** @param {unknown} valor @returns {valor is Forma[]} */ (valor): valor is Forma[] => {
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
export function esRegistroDe<Forma>(esForma: Guarda<Forma>): Guarda<Record<string, Forma>> {
  return /** @param {unknown} valor @returns {valor is Record<string, Forma>} */ (
    valor,
  ): valor is Record<string, Forma> =>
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
export function esOpcional<Forma>(esForma: Guarda<Forma>): Guarda<Forma | undefined> {
  return /** @param {unknown} valor @returns {valor is Forma | undefined} */ (valor): valor is Forma | undefined =>
    valor === undefined || esForma(valor);
}

/**
 * @template Forma
 * @param {(valor: unknown) => valor is Forma} esForma
 * @returns {(valor: unknown) => valor is Forma | null}
 */
export function esNuloO<Forma>(esForma: Guarda<Forma>): Guarda<Forma | null> {
  return /** @param {unknown} valor @returns {valor is Forma | null} */ (valor): valor is Forma | null =>
    valor === null || esForma(valor);
}

/**
 * @template {Record<string, (valor: unknown) => valor is unknown>} Campos
 * @param {Campos} campos
 * @returns {(valor: unknown) => valor is FormaDe<Campos>}
 */
export function esFormaDe<Campos extends Record<string, Guarda<unknown>>>(campos: Campos): Guarda<FormaDe<Campos>> {
  return (
    /**
     * @param {unknown} valor
     * @returns {valor is FormaDe<Campos>}
     */
    (valor): valor is FormaDe<Campos> =>
      esObjeto(valor) &&
      Object.entries(campos).every(([clave, esCampo]) =>
        esCampo(Object.hasOwn(valor, clave) ? valor[clave] : undefined),
      )
  );
}
