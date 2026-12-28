import { urlDeGuion } from '../confianza.js';
import { esObjeto } from '../json.js';
import { inicioDelTramo, MEDIDAS, medirTramo } from '../marcas-de-tiempo.js';
import { estadoDelPaquete } from '../paquete-sin-conexion.js';
import { MS_POR_SEGUNDO } from '../tiempo.js';

const SIN_CONTENIDO = 204;
const CONTENIDO_REINICIADO = 205;
const SIN_CAMBIOS = 304;
const SIN_CUERPO = Object.freeze([SIN_CONTENIDO, CONTENIDO_REINICIADO, SIN_CAMBIOS]);
const ESTADO_MINIMO = 200;
const ESTADO_MAXIMO = 599;
const SEGUNDOS_DE_PLAZO_PROPIO = 120;
const PLAZO_PROPIO_MS = SEGUNDOS_DE_PLAZO_PROPIO * MS_POR_SEGUNDO;
const SIN_PETICION = -1;

/**
 * @typedef {{ id: number, status?: number, headers?: [string, string][], body?: string | null, fallo?: true,
 *   noCoincide?: true, sinClave?: true, sinRespuesta?: true }} RespuestaDelMotor
 */

/** @type {Worker | null} */
let worker = null;
let siguiente = 0;
/**
 * @type {Map<number, (datos: unknown) => void>}
 */
const pendientes = new Map();
/**
 * @typedef {{ primerAnalisis: Promise<string>, completa: Promise<string>, estaCompleta: boolean,
 *   esperaCancelada: boolean }} CopiaSeguida
 * @type {CopiaSeguida | null}
 */
let copia = null;
let revisarLaCopia = false;
/**
 * @type {{ worker: Worker, desde: number } | null}
 */
let sinClave = null;
const FASES_DE_LA_CARGA = new Set(['comprobado', 'motor', 'datos', 'vectores', 'clasificador']);
/** @type {Set<(fase: string) => void>} */
const oyentesDeLaCarga = new Set();

/**
 * @param {(fase: string) => void} oyente
 * @returns {() => void}
 */
export function escucharLaCarga(oyente) {
  oyentesDeLaCarga.add(oyente);
  return () => oyentesDeLaCarga.delete(oyente);
}

/**
 * @returns {TypeError}
 */
function falloDelMotor() {
  return new TypeError('El motor del dispositivo no ha podido responder');
}

export class CopiaDelPaqueteIncompleta extends TypeError {
  /** @override */
  name = 'CopiaDelPaqueteIncompleta';
}

export class MotorQueNoCoincide extends TypeError {
  /** @override */
  name = 'MotorQueNoCoincide';
}

export class MotorBloqueado extends TypeError {
  /** @override */
  name = 'MotorBloqueado';
}

/**
 * @param {Worker} creado
 * @param {{ sinRespuesta?: true }} [motivo]
 */
function soltarElWorker(creado, motivo = {}) {
  if (worker !== creado) {
    return;
  }
  creado.terminate();
  worker = null;
  for (const resolver of pendientes.values()) {
    resolver({ id: SIN_PETICION, fallo: true, ...motivo });
  }
  pendientes.clear();
}

/**
 * @returns {Worker}
 */
function elWorker() {
  if (worker) {
    return worker;
  }
  const creado = new Worker(urlDeGuion(new URL('./worker.js', import.meta.url)), { type: 'module' });
  creado.addEventListener('message', (/** @type {MessageEvent<unknown>} */ { data }) => {
    if (esObjeto(data) && typeof data.fase === 'string' && FASES_DE_LA_CARGA.has(data.fase)) {
      for (const oyente of oyentesDeLaCarga) {
        oyente(data.fase);
      }
      return;
    }
    if (!esObjeto(data) || typeof data.id !== 'number') {
      return;
    }
    pendientes.get(data.id)?.(data);
    pendientes.delete(data.id);
  });
  const caido = () => soltarElWorker(creado);
  creado.addEventListener('error', caido);
  creado.addEventListener('messageerror', caido);
  worker = creado;
  return creado;
}

/** @param {string} version */
function carpetaDe(version) {
  return new URL(`../../paquete/${version}/`, import.meta.url).href;
}

/**
 * @returns {CopiaSeguida}
 */
function laCopia() {
  if (copia) {
    return copia;
  }
  const revisar = revisarLaCopia;
  revisarLaCopia = false;
  /** @type {(carpeta: string) => void} */
  let alPrimerAnalisis = () => {};
  /** @type {Promise<string>} */
  const primerAnalisis = new Promise((resolver) => {
    alPrimerAnalisis = resolver;
  });
  const completa = estadoDelPaquete({
    revisar,
    alPrimerAnalisis: (version) => alPrimerAnalisis(carpetaDe(version)),
  }).then(({ version, completo }) => {
    if (!completo) {
      throw new CopiaDelPaqueteIncompleta('No se ha podido guardar el paquete de Faro');
    }
    seguida.estaCompleta = true;
    return carpetaDe(version);
  });
  /** @type {CopiaSeguida} */
  const seguida = {
    primerAnalisis: Promise.race([primerAnalisis, completa]),
    completa,
    estaCompleta: false,
    esperaCancelada: false,
  };
  completa.catch(() => {
    if (copia === seguida) {
      copia = null;
    }
  });
  copia = seguida;
  return seguida;
}

/**
 * @template T
 * @param {Promise<T>} promesa
 * @param {AbortSignal | undefined} signal
 * @returns {Promise<T>}
 */
function hastaQueSeCancele(promesa, signal) {
  if (!signal) {
    return promesa;
  }
  /** @type {() => void} */
  let alCancelar = () => {};
  /** @type {Promise<never>} */
  const cancelada = new Promise((_, rechazar) => {
    alCancelar = () => rechazar(signal.reason);
    if (signal.aborted) {
      alCancelar();
      return;
    }
    signal.addEventListener('abort', alCancelar, { once: true });
  });
  return Promise.race([promesa, cancelada]).finally(() => signal.removeEventListener('abort', alCancelar));
}

/**
 * @typedef {{ alEsperarLaCopia?: () => void, alTenerLaCopia?: () => void }} AvisosDeLaCopia
 */

/**
 * @param {CopiaSeguida} seguida
 * @param {'primerAnalisis' | 'completa'} parte
 * @param {AbortSignal | undefined} signal
 * @param {AvisosDeLaCopia} avisos
 * @returns {Promise<string>}
 */
async function esperarLaCopia(seguida, parte, signal, { alEsperarLaCopia, alTenerLaCopia }) {
  alEsperarLaCopia?.();
  try {
    const carpeta = await hastaQueSeCancele(seguida[parte], signal);
    alTenerLaCopia?.();
    return carpeta;
  } catch (error) {
    seguida.esperaCancelada ||= signal?.aborted === true;
    throw error;
  }
}

/**
 * @param {AbortSignal | undefined} signal
 * @param {AvisosDeLaCopia} avisos
 */
async function esperarElPrimerAnalisis(signal, avisos) {
  const anterior = laCopia();
  const reanuda = anterior.esperaCancelada;
  try {
    return { seguida: anterior, paquete: await esperarLaCopia(anterior, 'primerAnalisis', signal, avisos) };
  } catch (error) {
    if (!reanuda || signal?.aborted || !(error instanceof CopiaDelPaqueteIncompleta)) {
      throw error;
    }
  }
  const seguida = laCopia();
  return { seguida, paquete: await esperarLaCopia(seguida, 'primerAnalisis', signal, avisos) };
}

/**
 * @param {Omit<import('./worker.js').PeticionAlMotor, 'id'>} peticion
 * @param {AbortSignal | undefined} signal
 * @returns {Promise<unknown>}
 */
function preguntar(peticion, signal) {
  const id = ++siguiente;
  return new Promise((resolver, rechazar) => {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let plazo;
    const terminar = () => {
      clearTimeout(plazo);
      pendientes.delete(id);
      signal?.removeEventListener('abort', alCancelar);
    };
    const alCancelar = () => {
      signal?.removeEventListener('abort', alCancelar);
      rechazar(signal?.reason);
    };
    if (signal?.aborted) {
      rechazar(signal.reason);
      return;
    }
    signal?.addEventListener('abort', alCancelar, { once: true });
    pendientes.set(id, (datos) => {
      terminar();
      resolver(datos);
    });
    try {
      const atiende = elWorker();
      plazo = setTimeout(() => soltarElWorker(atiende, { sinRespuesta: true }), PLAZO_PROPIO_MS);
      atiende.postMessage({ id, ...peticion });
    } catch {
      terminar();
      rechazar(falloDelMotor());
    }
  });
}

/**
 * @param {unknown} datos
 * @returns {datos is RespuestaDelMotor & { status: number }}
 */
function esRespuestaDelMotor(datos) {
  if (!esObjeto(datos)) {
    return false;
  }
  const { status, headers, body } = datos;
  return (
    Number.isInteger(status) &&
    Number(status) >= ESTADO_MINIMO &&
    Number(status) <= ESTADO_MAXIMO &&
    (headers === undefined ||
      (Array.isArray(headers) &&
        headers.every(
          (par) => Array.isArray(par) && par.length === 2 && par.every((parte) => typeof parte === 'string'),
        ))) &&
    (body === undefined || body === null || typeof body === 'string')
  );
}

/**
 * @param {Omit<import('./worker.js').PeticionAlMotor, 'id'>} peticion
 * @param {AbortSignal | undefined} signal
 * @returns {Promise<unknown>}
 */
async function preguntarMedido(peticion, signal) {
  const inicio = inicioDelTramo();
  const datos = await preguntar(peticion, signal);
  medirTramo(MEDIDAS.idaYVuelta, inicio, { ruta: new URL(peticion.url).pathname });
  return datos;
}

function soltarSiSigueSinClave() {
  if (sinClave && sinClave.worker === worker && Date.now() - sinClave.desde >= PLAZO_PROPIO_MS) {
    soltarElWorker(sinClave.worker);
    sinClave = null;
  }
}

/**
 * @param {unknown} datos
 * @param {number} enviada
 * @returns {TypeError}
 */
function errorDelFallo(datos, enviada) {
  if (esObjeto(datos) && datos.sinClave === true) {
    if (worker && sinClave?.worker !== worker) {
      sinClave = { worker, desde: enviada };
    }
    return new MotorBloqueado('El motor del dispositivo no ha podido leer ni guardar su clave');
  }
  copia = null;
  revisarLaCopia = true;
  if (esObjeto(datos) && datos.noCoincide === true) {
    return new MotorQueNoCoincide('El motor del dispositivo no es el de esta versión');
  }
  if (esObjeto(datos) && datos.sinRespuesta === true) {
    return new MotorBloqueado('El motor del dispositivo no ha respondido a tiempo');
  }
  return falloDelMotor();
}

/**
 * @param {string} direccion
 * @param {RequestInit} opciones
 * @param {AvisosDeLaCopia} [avisos]
 * @returns {Promise<Response>}
 */
export async function pedirAlMotorLocal(direccion, opciones, avisos = {}) {
  const signal = opciones.signal ?? undefined;
  const inicioDeLaEspera = inicioDelTramo();
  const { seguida, paquete } = await esperarElPrimerAnalisis(signal, avisos);
  medirTramo(MEDIDAS.esperaDeLaCopia, inicioDeLaEspera, { copia: 'primer-analisis' });
  soltarSiSigueSinClave();
  const enviada = Date.now();
  const url = new URL(direccion, location.href);
  const peticion = {
    url: url.href,
    method: opciones.method ?? 'GET',
    headers: [...new Headers(opciones.headers)],
    body: typeof opciones.body === 'string' ? opciones.body : null,
  };
  let datos = await preguntarMedido({ ...peticion, paquete, completo: seguida.estaCompleta }, signal);
  if (esObjeto(datos) && datos.faltaElResto === true) {
    const inicioDelResto = inicioDelTramo();
    const entera = await esperarLaCopia(seguida, 'completa', signal, avisos);
    medirTramo(MEDIDAS.esperaDeLaCopia, inicioDelResto, { copia: 'completa' });
    datos = await preguntarMedido({ ...peticion, paquete: entera, completo: true }, signal);
  }
  if (!esRespuestaDelMotor(datos) || datos.fallo) {
    throw errorDelFallo(datos, enviada);
  }
  sinClave = null;
  const cuerpo = SIN_CUERPO.includes(datos.status) ? null : datos.body;
  return new Response(cuerpo, {
    status: datos.status,
    ...(datos.headers === undefined ? {} : { headers: datos.headers }),
  });
}
