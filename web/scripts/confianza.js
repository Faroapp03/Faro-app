import { HtmlNoAdmitido, informeAdmitido } from './confianza/informe.js';

export { HtmlNoAdmitido };

export const POLITICAS = /** @type {const} */ (['faro-guiones', 'faro-informe']);
const [POLITICA_DE_GUIONES, POLITICA_DEL_INFORME] = POLITICAS;

const GUIONES_PROPIOS = new Set([
  'service-worker.js',
  'scripts/motor-local/worker.js',
  'motor/src/plataforma/navegador/trabajador-de-cursos.js',
]);

const RAIZ = new URL('../', import.meta.url);

/**
 * @typedef {{ createScriptURL(texto: string): unknown, createHTML(texto: string): unknown }} Politica
 */
/**
 * @typedef {{ createPolicy(nombre: string, reglas: Record<string, (texto: string) => string>): Politica }} Fabrica
 */
/** @typedef {{ guiones: Politica, informe: Politica }} Politicas */

export class GuionNoAdmitido extends TypeError {}

/**
 * @param {string} direccion
 * @returns {string}
 */
function guionAdmitido(direccion) {
  const url = new URL(direccion, RAIZ);
  const ruta = url.pathname.slice(RAIZ.pathname.length);
  const propio =
    url.origin === RAIZ.origin &&
    url.pathname.startsWith(RAIZ.pathname) &&
    (GUIONES_PROPIOS.has(ruta) || /^motor-oficios\/motor-[a-f0-9]{16}\.js$/.test(ruta));
  if (!propio) {
    throw new GuionNoAdmitido(`Guion no admitido: ${direccion}`);
  }
  return url.href;
}

/**
 * @type {Politicas | null | undefined}
 */
let politicas;

/**
 * @param {unknown} valor
 * @returns {valor is Fabrica}
 */
function esFabrica(valor) {
  return (
    typeof valor === 'object' && valor !== null && 'createPolicy' in valor && typeof valor.createPolicy === 'function'
  );
}

/**
 * @returns {Politicas | null}
 */
function lasPoliticas() {
  if (politicas !== undefined) {
    return politicas;
  }
  /** @type {unknown} */
  const fabrica = Reflect.get(globalThis, 'trustedTypes');
  politicas = esFabrica(fabrica)
    ? {
        guiones: fabrica.createPolicy(POLITICA_DE_GUIONES, { createScriptURL: guionAdmitido }),
        informe: fabrica.createPolicy(POLITICA_DEL_INFORME, { createHTML: informeAdmitido }),
      }
    : null;
  return politicas;
}

/**
 * @param {string | URL} direccion
 * @returns {string}
 */
export function urlDeGuion(direccion) {
  const texto = String(direccion);
  const politica = lasPoliticas()?.guiones;
  return /** @type {string} */ (politica ? politica.createScriptURL(texto) : guionAdmitido(texto));
}

/**
 * @param {unknown} html
 * @returns {string}
 */
export function htmlDeConfianza(html) {
  if (typeof html !== 'string') {
    throw new HtmlNoAdmitido('El informe trae HTML que la web no admite (se esperaba texto)');
  }
  const politica = lasPoliticas()?.informe;
  return /** @type {string} */ (politica ? politica.createHTML(html) : informeAdmitido(html));
}
