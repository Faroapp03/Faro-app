import { camposDe } from '../json.js';
import { MAX_LETRAS_OCUPACION_PERSONA } from './traduccion-api.js';

/** @import { CuerpoDeLaApi } from './traduccion-api.js' */

const PRIVACIDAD = new URL('../../motor/src/seguridad/privacidad.js', import.meta.url).href;
const AVISOS = new URL('../../motor/src/seguridad/avisos.js', import.meta.url).href;
const LIMITES = new URL('../../motor/src/seguridad/limites.js', import.meta.url).href;

/**
 * @typedef {{ texto: string, eliminados: number }} Limpieza
 * @typedef {{ limpiar: (texto: string) => Limpieza, avisoEs: string, avisoCa: string, maxTarea: number }} Limpiador
 */
/** @typedef {Record<string, unknown>} Cuerpo */
/** @typedef {(texto: unknown, maximo: number) => unknown} Limpiar */
/** @typedef {(cuerpo: Cuerpo, limpiar: Limpiar) => void} Campo */

/**
 * @type {Promise<Limpiador | null> | null}
 */
let carga = null;

/**
 * @returns {Promise<Limpiador | null>}
 */
function cargarLimpieza() {
  carga ??= importarLimpieza().catch(olvidarLaCarga);
  return carga;
}

/** @returns {null} */
function olvidarLaCarga() {
  carga = null;
  return null;
}

class LimpiezaDistinta extends Error {
  /** @param {string} pieza */
  constructor(pieza) {
    super(`La limpieza del motor compilado no trae ${pieza} con su tipo`);
    this.name = 'LimpiezaDistinta';
  }
}

export class RutaSinFiltro extends Error {
  /** @param {string} ruta */
  constructor(ruta) {
    super(`La ruta ${ruta} lleva cuerpo y no está en la lista del filtro de datos personales: no sale`);
    this.name = 'RutaSinFiltro';
  }
}

/** @param {unknown} valor @returns {valor is number} */
function esMaximo(valor) {
  return Number.isSafeInteger(valor) && Number(valor) > 0;
}

/**
 * @param {Record<string, unknown>} privacidad
 * @param {Record<string, unknown>} avisos
 * @param {Record<string, unknown>} limites
 * @returns {Limpiador}
 */
function limpiadorDe(privacidad, avisos, limites) {
  const { limpiarDatosPersonales: limpiar } = privacidad;
  const { AVISO_DATOS: avisoEs, AVISO_DATOS_CA: avisoCa } = avisos;
  const { MAX_TAREA: maxTarea } = limites;
  if (typeof limpiar !== 'function') {
    throw new LimpiezaDistinta('limpiarDatosPersonales');
  }
  if (typeof avisoEs !== 'string' || typeof avisoCa !== 'string') {
    throw new LimpiezaDistinta('AVISO_DATOS y AVISO_DATOS_CA');
  }
  if (!esMaximo(maxTarea)) {
    throw new LimpiezaDistinta('MAX_TAREA');
  }
  return { limpiar: /** @type {Limpiador['limpiar']} */ (limpiar), avisoEs, avisoCa, maxTarea };
}

/**
 * @returns {Promise<Limpiador>}
 */
async function importarLimpieza() {
  const [privacidad, avisos, limites] = await Promise.all([import(PRIVACIDAD), import(AVISOS), import(LIMITES)]);
  return limpiadorDe(privacidad, avisos, limites);
}

/** @param {string} nombre @param {number} maximo @returns {Campo} */
function texto(nombre, maximo) {
  return (cuerpo, limpiar) => {
    cuerpo[nombre] = limpiar(cuerpo[nombre], maximo);
  };
}
/**
 * @param {string} nombre
 * @param {string} clave
 * @param {number} maximo
 * @returns {Campo}
 */
function textoDeCadaUno(nombre, clave, maximo) {
  return (cuerpo, limpiar) => {
    const lista = cuerpo[nombre];
    if (!Array.isArray(lista)) {
      return;
    }
    cuerpo[nombre] = lista.map((objeto) =>
      objeto && typeof objeto === 'object' ? { ...objeto, [clave]: limpiar(objeto[clave], maximo) } : objeto,
    );
  };
}

/**
 * @param {Pick<Limpiador, 'maxTarea'>} limites
 * @returns {Record<string, Campo[]>}
 */
function textosPorRuta({ maxTarea }) {
  return {
    '/informe': [textoDeCadaUno('tareas', 'texto', maxTarea), texto('ocupacionPersona', MAX_LETRAS_OCUPACION_PERSONA)],
  };
}

/** @param {string} ruta @returns {string} */
function sinConsulta(ruta) {
  const consulta = ruta.indexOf('?');
  return consulta < 0 ? ruta : ruta.slice(0, consulta);
}

const RUTAS_FILTRADAS = new Set(Object.keys(textosPorRuta({ maxTarea: 0 })));

/**
 * @param {string} ruta
 * @returns {boolean}
 */
export function rutaFiltrada(ruta) {
  return RUTAS_FILTRADAS.has(sinConsulta(ruta));
}

const SUSTITUTO_ALTO = { desde: 0xd800, hasta: 0xdbff };
const SUSTITUTO_BAJO = { desde: 0xdc00, hasta: 0xdfff };

/** @param {string} texto @param {number} maximo */
function prefijoLimpio(texto, maximo) {
  const ultima = texto.charCodeAt(maximo - 1);
  const siguiente = texto.charCodeAt(maximo);
  const partido =
    ultima >= SUSTITUTO_ALTO.desde &&
    ultima <= SUSTITUTO_ALTO.hasta &&
    siguiente >= SUSTITUTO_BAJO.desde &&
    siguiente <= SUSTITUTO_BAJO.hasta;
  return texto.slice(0, partido ? maximo - 1 : maximo);
}

/**
 * @param {Limpiador} limpiador
 * @param {string} ruta
 * @param {Cuerpo} cuerpo
 * @returns {{ cuerpo: Cuerpo, eliminados: number }}
 */
export function limpiarCuerpo(limpiador, ruta, cuerpo) {
  const campos = textosPorRuta(limpiador)[sinConsulta(ruta)];
  if (!campos) {
    throw new RutaSinFiltro(sinConsulta(ruta));
  }
  let eliminados = 0;
  /** @type {Limpiar} */
  const limpiar = (valor, maximo) => {
    if (typeof valor !== 'string') {
      return valor;
    }
    const hecho = limpiador.limpiar(valor);
    eliminados += hecho.eliminados;
    return hecho.eliminados ? prefijoLimpio(hecho.texto, maximo) : valor;
  };
  const resultado = { ...cuerpo };
  for (const campo of campos) {
    campo(resultado, limpiar);
  }
  return { cuerpo: resultado, eliminados };
}

/**
 * @param {Limpiador} limpiador
 * @param {unknown} datos
 * @param {number} eliminados
 * @param {unknown} idioma
 * @returns {unknown}
 */
export function conAvisoDeDatos(limpiador, datos, eliminados, idioma) {
  if (!eliminados || !datos || typeof datos !== 'object' || Array.isArray(datos)) {
    return datos;
  }
  const respuesta = camposDe(datos);
  /** @type {readonly unknown[]} */
  const avisos = Array.isArray(respuesta.avisos) ? respuesta.avisos : [];
  if (avisos.some((aviso) => camposDe(aviso).tipo === 'datos-personales')) {
    return datos;
  }
  const texto = idioma === 'ca' ? limpiador.avisoCa : limpiador.avisoEs;
  /** @type {Record<string, unknown>} */
  const conAviso = { ...respuesta, avisos: [...avisos, { tipo: 'datos-personales', texto }] };
  if (typeof respuesta.datosEliminados === 'number') {
    conAviso.datosEliminados = respuesta.datosEliminados + eliminados;
  }
  return conAviso;
}

/**
 * @param {string} ruta
 * @param {Cuerpo | undefined} cuerpo
 * @returns {Promise<{ cuerpo: Cuerpo | undefined, conAviso: (datos: CuerpoDeLaApi) => CuerpoDeLaApi } | null>}
 */
export async function minimizarParaEnviar(ruta, cuerpo) {
  const igual = { cuerpo, conAviso: (/** @type {CuerpoDeLaApi} */ datos) => datos };
  if (cuerpo === undefined) {
    return igual;
  }
  if (!rutaFiltrada(ruta)) {
    throw new RutaSinFiltro(sinConsulta(ruta));
  }
  const limpiador = await cargarLimpieza();
  if (!limpiador) {
    return null;
  }
  const limpio = limpiarCuerpo(limpiador, ruta, cuerpo);
  return {
    cuerpo: limpio.cuerpo,
    conAviso: (datos) => camposDe(conAvisoDeDatos(limpiador, datos, limpio.eliminados, cuerpo.idioma)),
  };
}

/**
 * @param {string} texto
 * @param {AbortSignal} signal
 * @returns {Promise<{ texto: string, avisos: import('./traduccion-api.js').Aviso[] } | null>}
 */
export async function limpiarTareaLocal(texto, signal) {
  const limpiador = await cargarLimpieza();
  if (!limpiador) {
    return null;
  }
  signal.throwIfAborted();
  const limpio = limpiador.limpiar(texto);
  return {
    texto: prefijoLimpio(limpio.texto, limpiador.maxTarea),
    avisos: limpio.eliminados ? [{ tipo: 'datos-personales', texto: limpiador.avisoEs }] : [],
  };
}
