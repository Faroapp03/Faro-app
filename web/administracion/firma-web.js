/** @typedef {'sin-firma'|'vigente'|'aviso'|'alarma'|'caducada'|'ilegible'} EstadoFirmaWeb */
/** @typedef {Readonly<{estado:EstadoFirmaWeb,dias:number|null,caduca:string|null}>} VigenciaFirmaWeb */

export const ESTADOS_FIRMA_WEB = Object.freeze(
  /** @type {const} */ (['sin-firma', 'vigente', 'aviso', 'alarma', 'caducada', 'ilegible']),
);
export const DIAS_DE_AVISO = 30;
export const DIAS_DE_ALARMA = 7;

const FORMATO = 1;
const DIA_MS = 86_400_000;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/u;
const CARACTERES_POR_GRUPO = 4;
const LECTOR_UTF8 = new TextDecoder('utf-8', { fatal: true });
/** @type {VigenciaFirmaWeb} */
const SIN_FIRMA = Object.freeze({ estado: 'sin-firma', dias: null, caduca: null });
/** @type {VigenciaFirmaWeb} */
const ILEGIBLE = Object.freeze({ estado: 'ilegible', dias: null, caduca: null });

/** @param {string} texto @returns {unknown} */
function jsonDe(texto) {
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}
/**
 * @param {unknown} sobre
 * @returns {unknown}
 */
function contenidoDelSobre(sobre) {
  const codificado = /** @type {{contenido?:unknown}|null|undefined} */ (sobre)?.contenido;
  if (typeof codificado !== 'string' || !BASE64.test(codificado) || codificado.length % CARACTERES_POR_GRUPO !== 0) {
    return undefined;
  }
  try {
    return jsonDe(LECTOR_UTF8.decode(Uint8Array.from(atob(codificado), (letra) => letra.charCodeAt(0))));
  } catch {
    return undefined;
  }
}
/**
 * @param {unknown} sobre
 * @returns {string|null}
 */
function caducidadDelSobre(sobre) {
  const contenido = /** @type {{formato?:unknown,caduca?:unknown}|null|undefined} */ (contenidoDelSobre(sobre));
  const caduca = contenido?.formato === FORMATO ? contenido.caduca : null;
  return typeof caduca === 'string' && Number.isFinite(Date.parse(caduca)) ? caduca : null;
}
/** @param {number} dias @returns {EstadoFirmaWeb} */
function estadoDe(dias) {
  if (dias <= 0) {
    return 'caducada';
  }
  if (dias <= DIAS_DE_ALARMA) {
    return 'alarma';
  }
  return dias <= DIAS_DE_AVISO ? 'aviso' : 'vigente';
}

/**
 * @param {unknown} documento
 * @param {number} ahora
 * @returns {VigenciaFirmaWeb}
 */
export function vigenciaDeFirma(documento, ahora) {
  const firmas = /** @type {{formato?:unknown,certificado?:unknown,declaracion?:unknown}|null|undefined} */ (documento);
  const delCertificado = caducidadDelSobre(firmas?.certificado);
  const deLaDeclaracion = caducidadDelSobre(firmas?.declaracion);
  if (firmas?.formato !== FORMATO || delCertificado === null || deLaDeclaracion === null || !Number.isFinite(ahora)) {
    return ILEGIBLE;
  }
  const caduca = Date.parse(deLaDeclaracion) < Date.parse(delCertificado) ? deLaDeclaracion : delCertificado;
  const dias = Math.floor((Date.parse(caduca) - ahora) / DIA_MS);
  return Object.freeze({ estado: estadoDe(dias), dias, caduca });
}

/**
 * @param {Readonly<{ok:boolean,cuerpo:string}>} respuesta
 * @param {number} ahora
 * @returns {VigenciaFirmaWeb}
 */
export function vigenciaDeRespuesta({ ok, cuerpo }, ahora) {
  return ok ? vigenciaDeFirma(jsonDe(cuerpo), ahora) : SIN_FIRMA;
}
