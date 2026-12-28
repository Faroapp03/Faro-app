// Generado desde src/administracion/edicion-nueva-datos.js; no editar esta copia.
/**
 * @typedef {'publicada-sin-microdatos'|'pendiente-de-incorporar'|'detenida-por-controles'} EstadoEdicionNuevaDatos
 * @typedef {'enunciado-distinto'|'tablas'|'controles'} MotivoDetencionDatos
 * @typedef {'pregunta'|'periodo'|'opciones'|'codigos'} ParteEnunciadoDatos
 * @typedef {Readonly<{estado:EstadoEdicionNuevaDatos,anio:string,observadoEn:string,huellaCatalogo:string,motivo?:MotivoDetencionDatos,partes?:readonly ParteEnunciadoDatos[]}>} EdicionNuevaDatos
 * @typedef {'edicion-no-verificable'|'observacion-anterior-descartada'|'sin-contraste-con-la-tich'|'sin-contraste-del-motivo'|'edicion-no-coincide'} AvisoEdicionDatos
 */

/** @type {readonly EstadoEdicionNuevaDatos[]} */
export const ESTADOS_EDICION_NUEVA = ['publicada-sin-microdatos', 'pendiente-de-incorporar', 'detenida-por-controles'];
const CLAVES = ['estado', 'anio', 'observadoEn', 'huellaCatalogo'];
/** @type {readonly MotivoDetencionDatos[]} */
export const MOTIVOS_DETENCION = ['enunciado-distinto', 'tablas', 'controles'];
/** @type {readonly ParteEnunciadoDatos[]} */
export const PARTES_ENUNCIADO = ['pregunta', 'periodo', 'opciones', 'codigos'];
const DESCARTADA = 'observacion-anterior-descartada';
/** @type {readonly AvisoEdicionDatos[]} */
export const AVISOS_EDICION = [
  'edicion-no-verificable',
  DESCARTADA,
  'sin-contraste-con-la-tich',
  'sin-contraste-del-motivo',
  'edicion-no-coincide',
];
const INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** @param {boolean} condicion @returns {asserts condicion} */
function exigir(condicion) {
  if (!condicion) {
    throw new Error('Estado de datos del panel no válido');
  }
}

const CLAVES_FUENTE_V2 = ['id', 'politica', 'fecha', 'plazoDias', 'ultimaOperacion'];

const CAMPOS_DE_EDICION = ['edicionNueva', 'avisoEdicion', 'gruposEnSuGranGrupo', 'gruposSinClase'];
const RECUENTOS = ['gruposEnSuGranGrupo', 'gruposSinClase'];

/**
 * @param {unknown} entrada
 * @returns {readonly string[]}
 */
export function clavesDeFuenteV2(entrada) {
  const objeto = entrada !== null && typeof entrada === 'object';
  return [...CLAVES_FUENTE_V2, ...CAMPOS_DE_EDICION.filter((clave) => objeto && Object.hasOwn(entrada, clave))];
}

/**
 * @param {Record<string, unknown>} campos
 * @returns {Record<string, unknown>}
 */
export function sinEdicion(campos) {
  return Object.fromEntries(Object.entries(campos).filter(([clave]) => !CAMPOS_DE_EDICION.includes(clave)));
}

/**
 * @template {{politica: string}} T
 * @param {T} fila
 * @param {Record<string, unknown>} campos
 * @returns {T & {edicionNueva?: EdicionNuevaDatos, avisoEdicion?: AvisoEdicionDatos, gruposEnSuGranGrupo?: number, gruposSinClase?: number}}
 */
export function conEdicionNueva(fila, campos) {
  const tiene = (/** @type {string} */ clave) => Object.hasOwn(campos, clave);
  if (!CAMPOS_DE_EDICION.some(tiene)) {
    return fila;
  }
  exigir(fila.politica === 'edición');
  const elegido = tiene('avisoEdicion') ? AVISOS_EDICION.find((posible) => posible === campos.avisoEdicion) : undefined;
  exigir(!tiene('avisoEdicion') || (elegido !== undefined && tiene('edicionNueva') === (elegido === DESCARTADA)));
  for (const clave of RECUENTOS) {
    const valor = campos[clave];
    exigir(!tiene(clave) || (typeof valor === 'number' && Number.isSafeInteger(valor) && valor > 0));
  }
  return {
    ...fila,
    ...(elegido === undefined ? {} : { avisoEdicion: elegido }),
    ...(tiene('edicionNueva') ? { edicionNueva: leerEdicionNueva(campos.edicionNueva) } : {}),
    ...Object.fromEntries(RECUENTOS.filter(tiene).map((clave) => [clave, /** @type {number} */ (campos[clave])])),
  };
}

/**
 * @param {object} fila
 * @param {string} observadoEn
 * @returns {boolean}
 */
export function observadaAntesDe(fila, observadoEn) {
  const nueva = 'edicionNueva' in fila ? /** @type {EdicionNuevaDatos} */ (fila.edicionNueva) : null;
  return nueva === null || Date.parse(nueva.observadoEn) <= Date.parse(observadoEn);
}

/**
 * @param {Record<string, unknown>} valor
 * @returns {{motivo: MotivoDetencionDatos, partes?: readonly ParteEnunciadoDatos[]}}
 */
function leerDetencion(valor) {
  const motivo = MOTIVOS_DETENCION.find((posible) => posible === valor.motivo);
  exigir(motivo !== undefined);
  if (!Object.hasOwn(valor, 'partes')) {
    exigir(motivo !== 'enunciado-distinto');
    return { motivo };
  }
  const partes = valor.partes;
  exigir(Array.isArray(partes) && partes.length > 0 && motivo === 'enunciado-distinto');
  const enOrden = PARTES_ENUNCIADO.filter((parte) => partes.includes(parte));
  exigir(enOrden.length === partes.length && enOrden.every((parte, i) => parte === partes[i]));
  return { motivo, partes: Object.freeze(enOrden) };
}

/**
 * @param {unknown} entrada
 * @returns {EdicionNuevaDatos}
 */
function leerEdicionNueva(entrada) {
  exigir(entrada !== null && typeof entrada === 'object' && Object.getPrototypeOf(entrada) === Object.prototype);
  const valor = /** @type {Record<string, unknown>} */ (entrada);
  const { estado, anio, observadoEn: observado, huellaCatalogo } = valor;
  const elegido = ESTADOS_EDICION_NUEVA.find((posible) => posible === estado);
  const claves =
    elegido === 'detenida-por-controles'
      ? [...CLAVES, 'motivo', ...(Object.hasOwn(valor, 'partes') ? ['partes'] : [])]
      : CLAVES;
  exigir(Object.keys(entrada).length === claves.length && Object.getOwnPropertySymbols(entrada).length === 0);
  exigir(elegido !== undefined && claves.every((clave) => Object.hasOwn(valor, clave)));
  exigir(typeof anio === 'string' && /^\d{4}$/.test(anio));
  exigir(typeof observado === 'string' && INSTANTE.test(observado) && Number.isFinite(Date.parse(observado)));
  exigir(new Date(observado).toISOString().slice(0, -'.000Z'.length) === observado.slice(0, -1));
  exigir(typeof huellaCatalogo === 'string' && /^[0-9a-f]{64}$/.test(huellaCatalogo));
  const detencion = elegido === 'detenida-por-controles' ? leerDetencion(valor) : {};
  return Object.freeze({ estado: elegido, anio, observadoEn: observado, huellaCatalogo, ...detencion });
}
