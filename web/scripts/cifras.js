// Generado desde src/comun/cifras.js; no editar esta copia.
const DIGITOS_DE_MILES = 3;
const MITAD = 5;
const MAX_DECIMALES = 20;
const MAYOR_SIN_EXPONENTE = 1e21;
const FORMA_DECIMAL = /^(\d+)(?:\.(\d+))?$/u;

/** @param {string} entera */
function conPuntoDeMiles(entera) {
  const grupos = [];
  for (let fin = entera.length; fin > 0; fin -= DIGITOS_DE_MILES) {
    grupos.unshift(entera.slice(Math.max(0, fin - DIGITOS_DE_MILES), fin));
  }
  return grupos.join('.');
}

/**
 * @param {number} valor
 * @param {number} decimales
 * @returns {[string, string]}
 */
function redondeado(valor, decimales) {
  const forma = FORMA_DECIMAL.exec(String(valor));
  if (!forma && valor >= MAYOR_SIN_EXPONENTE) {
    return [BigInt(valor).toString(), '0'.repeat(decimales)];
  }
  if (!forma) {
    const [entera = '0', decimal = ''] = valor.toFixed(decimales).split('.');
    return [entera, decimal];
  }
  const [, entera = '0', decimal = ''] = forma;
  const cifras = BigInt(entera + decimal.slice(0, decimales).padEnd(decimales, '0'));
  const total = String(Number(decimal[decimales] ?? '0') >= MITAD ? cifras + 1n : cifras).padStart(decimales + 1, '0');
  return [total.slice(0, total.length - decimales), total.slice(total.length - decimales)];
}

/**
 * @param {number} valor
 * @param {number} [decimales]
 * @returns {string}
 */
export function cifra(valor, decimales = 0) {
  if (!Number.isFinite(valor) || !Number.isInteger(decimales) || decimales < 0 || decimales > MAX_DECIMALES) {
    throw new RangeError('La cifra no se puede escribir');
  }
  const [entera, decimal] = redondeado(Math.abs(valor), decimales);
  const signo = valor < 0 || Object.is(valor, -0) ? '-' : '';
  return `${signo}${conPuntoDeMiles(entera)}${decimal ? `,${decimal}` : ''}`;
}

/**
 * @param {number} valor
 * @param {number} maximo
 * @returns {string}
 */
export function cifraHasta(valor, maximo) {
  return cifra(valor, maximo).replace(/,(\d*?)0+$/u, (_, decimales) => (decimales ? `,${decimales}` : ''));
}

const DECIMALES_DEL_IMPORTE = 2;
const ESPACIO_DE_NO_SEPARACION = '\u00a0';

/**
 * @param {number} valor
 * @param {string|null} [moneda]
 * @returns {string}
 */
export function importe(valor, moneda = null) {
  const conCentimos = cifra(valor, DECIMALES_DEL_IMPORTE);
  const escrito = conCentimos.endsWith(',00') ? conCentimos.slice(0, -',00'.length) : conCentimos;
  if (!moneda) {
    return escrito;
  }
  return `${escrito}${ESPACIO_DE_NO_SEPARACION}${moneda === 'EUR' ? '€' : moneda}`;
}
