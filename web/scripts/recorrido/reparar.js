import { seguirAlServiceWorker } from '../paquete-sin-conexion.js';
import { traducible } from '../textos.js';
import {
  ErrorFaro,
  esInstalacionQueNoCoincide,
  esMotorQueNoCoincide,
  esServiceWorkerNoDisponible,
  esSinServiceWorker,
  requierePrepararElMotor,
  sePuedeReintentar,
} from './api/errores.js';
import { actualizarEspera, mostrarEspera, ofrecerSugerencias, quitarEspera } from './conversacion.js';
import { avisarDelFallo, enfocar, mostrarError } from './pagina.js';

/** @import { Sugerencia } from './conversacion.js' */

const REPARAR = traducible('recorrido.reparar');
const REINTENTAR = traducible('recorrido.reintentar');
const RECARGAR = traducible('recorrido.sin-textos.recargar');
const REPARANDO = traducible('recorrido.reparando');
const REPARADO = traducible('recorrido.reparado');
const BUSCAR_EN_LA_CLASIFICACION = traducible('recorrido.explorar.buscar');
export const ERROR_REPARAR_SIN_COMPLETAR = 'recorrido.error.reparar-sin-completar';
export const ERROR_REPARAR_NO_COINCIDE = 'recorrido.error.reparar-no-coincide';
const REPARAR_COPIA = 'REPARAR_COPIA';
const PROGRESO_DE_LA_REPARACION = 'PROGRESO_DE_LA_REPARACION';
const COPIA_REPARADA = 'COPIA_REPARADA';
let ultimaPeticion = 0;

/**
 * @typedef {{ ok: boolean, motivo?: string }} Resultado
 * @typedef {{ controller: { postMessage: (mensaje: unknown) => void } | null,
 *   addEventListener: (tipo: 'message', oyente: (evento: MessageEvent) => void) => void,
 *   removeEventListener: (tipo: 'message', oyente: (evento: MessageEvent) => void) => void }} Contenedor
 * @typedef {{ reparando: () => void, reparado: () => void, fallo: (error: ErrorFaro, reintentar: () => void) => void }} Conversacion
 * @typedef {{ contenedor?: Contenedor, recargar?: () => void, conversacion?: Conversacion,
 *   raiz?: { dataset: DOMStringMap } }} Entorno
 */

/** @type {Conversacion} */
const EN_LA_CONVERSACION = {
  reparando: () => mostrarEspera(REPARANDO),
  reparado: () => actualizarEspera(REPARADO),
  fallo: (error, reintentar) => {
    quitarEspera();
    avisarDelFallo(error);
    enfocar(ofrecerSugerencias([{ texto: REINTENTAR, accion: reintentar }]));
  },
};

/**
 * @param {unknown} datos
 * @param {string} tipo
 * @param {number} id
 * @returns {datos is { type: string, id: number, ok?: unknown, motivo?: unknown }}
 */
function esDeLaPeticion(datos, tipo, id) {
  return typeof datos === 'object' && datos !== null && 'type' in datos && datos.type === tipo && 'id' in datos
    ? datos.id === id
    : false;
}

/**
 * @param {Contenedor} contenedor
 * @param {{ postMessage: (mensaje: unknown) => void }} controlador
 * @returns {Promise<Resultado>}
 */
async function pedirLaReparacion(contenedor, controlador) {
  ultimaPeticion += 1;
  const id = ultimaPeticion;
  try {
    const datos = await seguirAlServiceWorker(contenedor, () => controlador.postMessage({ type: REPARAR_COPIA, id }), {
      esAviso: (aviso) => esDeLaPeticion(aviso, PROGRESO_DE_LA_REPARACION, id),
      esFinal: (respuesta) => esDeLaPeticion(respuesta, COPIA_REPARADA, id),
    });
    const { ok, motivo } = /** @type {{ ok?: unknown, motivo?: unknown }} */ (datos);
    return { ok: ok === true, ...(typeof motivo === 'string' ? { motivo } : {}) };
  } catch {
    return { ok: false, motivo: 'sin-respuesta' };
  }
}

/**
 * @param {Entorno} [entorno]
 * @returns {Promise<void>}
 */
export async function repararLaCopia({
  contenedor = globalThis.navigator?.serviceWorker,
  recargar = () => location.reload(),
  conversacion = EN_LA_CONVERSACION,
  raiz = document.documentElement,
} = {}) {
  const controlador = contenedor?.controller;
  if (!contenedor || !controlador) {
    recargar();
    return;
  }
  conversacion.reparando();
  const { ok, motivo } = await pedirLaReparacion(contenedor, controlador);
  if (ok) {
    conversacion.reparado();
    raiz.dataset.actualizando = '';
    recargar();
    return;
  }
  const clave = motivo === 'no-coincide' ? ERROR_REPARAR_NO_COINCIDE : ERROR_REPARAR_SIN_COMPLETAR;
  conversacion.fallo(new ErrorFaro(traducible(clave), 0, {}), () => {
    void repararLaCopia({ contenedor, recargar, conversacion, raiz });
  });
}

/**
 * @param {unknown} error
 * @param {Sugerencia[]} salidas
 * @param {Entorno} [entorno]
 * @returns {Sugerencia[]}
 */
export function salidasTrasElFallo(error, salidas, entorno = {}) {
  if (esSinServiceWorker(error)) {
    return [{ texto: RECARGAR, accion: entorno.recargar ?? (() => location.reload()) }];
  }
  if (esInstalacionQueNoCoincide(error) || esServiceWorkerNoDisponible(error)) {
    return [];
  }
  return esMotorQueNoCoincide(error) ? [{ texto: REPARAR, accion: () => void repararLaCopia(entorno) }] : salidas;
}

/**
 * @param {unknown} error
 * @param {() => void} explorar
 * @param {() => void} reintentar
 */
export function contarFalloAlClasificar(error, explorar, reintentar) {
  /** @type {HTMLElement | undefined} */
  let aviso;
  avisarDelFallo(error, (explicacion) => {
    aviso = mostrarError(explicacion);
  });
  const volverAIntentar = () => {
    aviso?.remove();
    reintentar();
  };
  const falloDePreparacion = requierePrepararElMotor(error);
  /** @type {Sugerencia[]} */
  const salidas = sePuedeReintentar(error) ? [{ texto: REINTENTAR, accion: volverAIntentar }] : [];
  if (falloDePreparacion && salidas[0]) {
    salidas[0].principal = true;
    salidas[0].clase = 'rc-reintentar-preparacion';
  }
  if (!falloDePreparacion) {
    salidas.push({ texto: BUSCAR_EN_LA_CLASIFICACION, accion: explorar });
  }
  enfocar(ofrecerSugerencias(salidasTrasElFallo(error, salidas)));
}
