import './servir.js';
import { urlDe } from './catalogo.js';
import { noEstaComprobado } from './comprobado.js';
import { reponerLaEntradaDelRecorrido } from './copia.js';
import { bytesDe, sinPararse } from './descarga.js';
import { PAQUETE, TAMANOS_DEL_PAQUETE } from './generado.js';
import {
  anotarElPrimerAnalisis,
  avanceDeLaCopia,
  delPrimerAnalisisGuardado,
  esDelPrimerAnalisis,
  guardarPorOrden,
  PRIMER_ANALISIS_DEL_PAQUETE,
} from './primer-analisis.js';

/** @typedef {import('./copia.js').ConMensaje} ConMensaje */

const PREFIJO_DEL_PAQUETE = 'faro-paquete-';
const COPIA_DEL_PAQUETE = PREFIJO_DEL_PAQUETE + PAQUETE;
const MANIFIESTO = 'manifiesto.json';
const RUTA_DEL_PAQUETE = /^paquete\/([0-9a-f]{16})\/[a-z0-9-]+\.json$/;
const PREPARAR_PAQUETE = 'PREPARAR_PAQUETE';
const ESTADO_DEL_PAQUETE = 'ESTADO_DEL_PAQUETE';
const PROGRESO_DEL_PAQUETE = 'PROGRESO_DEL_PAQUETE';
const DESCARGAS_A_LA_VEZ = 3;
const LATIDO_MS = 5000;
let ultimoAviso = 0;
const BASE_HEXADECIMAL = 16;
const CIFRAS_POR_BYTE = 2;
/**
 * @param {string} archivo
 * @returns {string}
 */
function urlDelPaquete(archivo) {
  if (!/^[a-z0-9-]+\.json$/.test(archivo)) {
    throw new Error(`${archivo}: no es un nombre de archivo del paquete`);
  }
  return urlDe(`paquete/${PAQUETE}/${archivo}`);
}

/**
 * @param {BufferSource} bytes
 * @returns {Promise<string>}
 */
async function sha256(bytes) {
  const resumen = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(resumen, (byte) => byte.toString(BASE_HEXADECIMAL).padStart(CIFRAS_POR_BYTE, '0')).join('');
}

function contarQueSigue() {
  if (Date.now() - ultimoAviso < LATIDO_MS) {
    return;
  }
  avisarALasPaginas({ type: PROGRESO_DEL_PAQUETE, version: PAQUETE });
}

/**
 * @param {string} archivo
 * @param {(huella: string) => boolean} cuadra
 * @param {(bytes: number) => void} [alRecibir]
 * @returns {Promise<ArrayBuffer>}
 */
const bajarComprobado = (archivo, cuadra, alRecibir) =>
  sinPararse(
    archivo,
    async (signal, recibido) => {
      const respuesta = await fetch(urlDelPaquete(archivo), { cache: 'no-store', signal });
      if (!respuesta.ok) {
        throw new Error(`${archivo}: ${respuesta.status}`);
      }
      recibido();
      const bytes = await bytesDe(respuesta, (acumulados) => {
        recibido();
        alRecibir?.(acumulados);
      });
      if (!cuadra(await sha256(bytes))) {
        throw new Error(`${archivo}: no coincide con su huella`);
      }
      return bytes;
    },
    contarQueSigue,
  );

/**
 * @param {string} archivo
 * @param {(huella: string) => boolean} cuadra
 * @param {(bytes: number) => void} [alRecibir]
 * @returns {Promise<ArrayBuffer>}
 */
const conUnaRepeticion = (archivo, cuadra, alRecibir) =>
  bajarComprobado(archivo, cuadra, alRecibir).catch(() => {
    alRecibir?.(0);
    return bajarComprobado(archivo, cuadra, alRecibir);
  });

/**
 * @param {ArrayBuffer} bytes
 * @returns {Response}
 */
const comoRespuesta = (bytes) =>
  new Response(bytes, { headers: { 'content-type': 'application/json; charset=utf-8' } });

/**
 * @param {readonly string[]} archivos
 * @returns {{ peso: (archivo: string) => number, total: number, exacto: boolean }}
 */
function pesosDelPaquete(archivos) {
  /** @type {Record<string, unknown>} */
  let escritos = {};
  try {
    escritos = JSON.parse(TAMANOS_DEL_PAQUETE) ?? {};
  } catch {}
  /** @param {string} archivo */
  const escrito = (archivo) => {
    const tamano = Object.hasOwn(escritos, archivo) ? escritos[archivo] : undefined;
    return typeof tamano === 'number' && Number.isInteger(tamano) && tamano > 0 ? tamano : null;
  };
  const conocidos = archivos.map(escrito).filter((tamano) => tamano !== null);
  const media = conocidos.length ? conocidos.reduce((suma, tamano) => suma + tamano, 0) / conocidos.length : 1;
  /** @param {string} archivo */
  const peso = (archivo) => escrito(archivo) ?? media;
  return {
    peso,
    total: archivos.reduce((suma, archivo) => suma + peso(archivo), 0),
    exacto: conocidos.length === archivos.length,
  };
}

/**
 * @param {{ archivos: number, guardados: number, bytes: number, total: number, exacto: boolean,
 *   primerAnalisis: { archivos: number, guardados: number, bytes: number, total: number } }} avance
 * @param {number} [bytesEnCurso]
 */
function contarProgreso({ archivos, guardados, bytes, total, exacto, primerAnalisis }, bytesEnCurso = 0) {
  avisarALasPaginas({
    type: PROGRESO_DEL_PAQUETE,
    version: PAQUETE,
    archivos,
    guardados,
    bytes: Math.round(bytes),
    bytesTotales: Math.round(total),
    exacto,
    primerAnalisis: {
      archivos: primerAnalisis.archivos,
      guardados: primerAnalisis.guardados,
      bytes: Math.round(primerAnalisis.bytes),
      bytesTotales: Math.round(primerAnalisis.total),
      bytesRecibidos: Math.round(primerAnalisis.bytes + bytesEnCurso),
    },
  });
}

/**
 * @param {Record<string, unknown>} mensaje
 */
function avisarALasPaginas(mensaje) {
  ultimoAviso = Date.now();
  Promise.resolve(self.clients.matchAll?.({ type: 'window' }))
    .then((ventanas) => {
      for (const ventana of ventanas ?? []) {
        ventana.postMessage(mensaje);
      }
    })
    .catch(() => {});
}

async function otrasCopiasDelPaquete() {
  const nombres = await caches.keys();
  const otras = nombres.filter((nombre) => nombre.startsWith(PREFIJO_DEL_PAQUETE) && nombre !== COPIA_DEL_PAQUETE);
  return Promise.all(
    otras.map(async (nombre) => ({
      version: nombre.slice(PREFIJO_DEL_PAQUETE.length),
      copia: await caches.open(nombre),
    })),
  );
}

/**
 * @param {readonly { version: string, copia: Cache }[]} otras
 * @param {string} archivo
 * @param {string} huella
 * @returns {Promise<ArrayBuffer | null>}
 */
async function deOtraCopia(otras, archivo, huella) {
  for (const { version, copia } of otras) {
    const guardada = await copia.match(urlDe(`paquete/${version}/${archivo}`));
    if (!guardada) {
      continue;
    }
    let bytes;
    try {
      bytes = await guardada.arrayBuffer();
    } catch {
      console.warn('Faro: una entrada guardada no se puede leer; se intenta otra copia o la red.');
      continue;
    }
    if ((await sha256(bytes)) === huella) {
      return bytes;
    }
  }
  return null;
}

/**
 * @param {Cache} copia
 * @param {readonly (readonly [archivo: string, huella: string])[]} pendientes
 * @param {readonly { version: string, copia: Cache }[]} otras
 * @param {ReturnType<typeof avanceDeLaCopia>} avance
 * @returns {Promise<string[]>}
 */
async function guardarPendientes(copia, pendientes, otras, avance) {
  const cola = [...pendientes];
  /** @type {string[]} */
  const fallos = [];
  const descargar = async () => {
    for (let siguiente = cola.shift(); siguiente; siguiente = cola.shift()) {
      const [archivo, huella] = siguiente;
      try {
        const bytes =
          (await deOtraCopia(otras, archivo, huella)) ??
          (await conUnaRepeticion(
            archivo,
            (calculada) => calculada === huella,
            (bytes) => avance.recibir(archivo, bytes),
          ));
        await copia.put(urlDelPaquete(archivo), comoRespuesta(bytes));
        avance.guardar(archivo);
      } catch (error) {
        avance.recibir(archivo, 0);
        fallos.push(/** @type {ConMensaje} */ (error)?.message ?? String(error));
      }
    }
  };
  await Promise.all(Array.from({ length: DESCARGAS_A_LA_VEZ }, descargar));
  return fallos;
}

async function borrarPaquetesViejos() {
  const nombres = await caches.keys();
  if (self.registration.installing || self.registration.waiting) {
    return;
  }
  const viejas = nombres.filter((nombre) => nombre.startsWith(PREFIJO_DEL_PAQUETE) && nombre !== COPIA_DEL_PAQUETE);
  await Promise.all(viejas.map((nombre) => caches.delete(nombre)));
}

/**
 * @param {ArrayBuffer} bytes
 * @returns {[archivo: string, huella: string][]}
 */
function entradasDelManifiesto(bytes) {
  const manifiesto = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes));
  if (!manifiesto || typeof manifiesto !== 'object' || Array.isArray(manifiesto)) {
    throw new Error('El manifiesto del paquete no es un objeto');
  }
  const entradas = Object.entries(manifiesto);
  if (!entradas.length) {
    throw new Error('El manifiesto del paquete está vacío');
  }
  return entradas.map(([archivo, entrada]) => {
    urlDelPaquete(archivo);
    if (
      archivo === MANIFIESTO ||
      !entrada ||
      typeof entrada !== 'object' ||
      Array.isArray(entrada) ||
      typeof entrada.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(entrada.sha256)
    ) {
      throw new Error(`${archivo}: no es una entrada del manifiesto del paquete`);
    }
    return [archivo, entrada.sha256];
  });
}

/**
 * @param {Response} respuesta
 * @param {string} huella
 * @returns {Promise<boolean>}
 */
async function cuadraLaEntradaGuardada(respuesta, huella) {
  try {
    return (await sha256(await respuesta.arrayBuffer())) === huella;
  } catch {
    return false;
  }
}

/**
 * @param {Cache} copia
 * @param {Response} guardado
 * @param {boolean} [revisar]
 * @returns {Promise<boolean>}
 */
async function leFaltaAlgo(copia, guardado, revisar = false) {
  try {
    const bytes = await guardado.arrayBuffer();
    if (!(await sha256(bytes)).startsWith(PAQUETE)) {
      return true;
    }
    const revisados = await Promise.all(
      entradasDelManifiesto(bytes).map(async ([archivo, huella]) => {
        const respuesta = await copia.match(urlDelPaquete(archivo));
        if (respuesta && revisar && !(await cuadraLaEntradaGuardada(respuesta, huella))) {
          await copia.delete(urlDelPaquete(archivo));
          return false;
        }
        return Boolean(respuesta);
      }),
    );
    return revisados.some((esta) => !esta);
  } catch {
    return true;
  }
}

/**
 * @param {Cache} copia
 * @param {{ bytes: ArrayBuffer, entradas: readonly (readonly [archivo: string, huella: string])[] }} manifiesto
 * @param {readonly (readonly [archivo: string, huella: string])[]} pendientes
 * @param {() => void} alGuardarElPrimerAnalisis
 * @returns {Promise<string[]>}
 */
async function guardarLoQueFalta(copia, manifiesto, pendientes, alGuardarElPrimerAnalisis) {
  const nombres = manifiesto.entradas.map(([archivo]) => archivo);
  const avance = avanceDeLaCopia(
    nombres,
    new Set(pendientes.map(([archivo]) => archivo)),
    pesosDelPaquete(nombres),
    contarProgreso,
  );
  const otras = await otrasCopiasDelPaquete();
  /** @param {readonly (readonly [archivo: string, huella: string])[]} tanda */
  const guardar = (tanda) => guardarPendientes(copia, tanda, otras, avance);
  return guardarPorOrden(pendientes, guardar, () => {
    anotarElPrimerAnalisis({
      deLaCopia: (clave) => copia.match(clave),
      manifiesto: urlDelPaquete(MANIFIESTO),
      respuesta: () => comoRespuesta(manifiesto.bytes.slice(0)),
      archivos: new Set(nombres.filter(esDelPrimerAnalisis).map(urlDelPaquete)),
    });
    alGuardarElPrimerAnalisis();
  });
}

/**
 * @param {boolean} [revisar]
 * @param {() => void} [alGuardarElPrimerAnalisis]
 * @returns {Promise<boolean>}
 */
async function llenarCopiaDelPaquete(revisar = false, alGuardarElPrimerAnalisis = () => {}) {
  anotarElPrimerAnalisis(null);
  const copia = await caches.open(COPIA_DEL_PAQUETE);
  const guardado = await copia.match(urlDelPaquete(MANIFIESTO));
  if (guardado && !(await leFaltaAlgo(copia, guardado, revisar))) {
    return true;
  }
  if (guardado) {
    console.warn('Faro: no se ha podido confirmar que la copia de los datos esté completa; se vuelve a comprobar.');
    await copia.delete(urlDelPaquete(MANIFIESTO));
  }
  ultimoAviso = Date.now();
  const bytesManifiesto = await conUnaRepeticion(MANIFIESTO, (huella) => huella.startsWith(PAQUETE));
  const entradas = entradasDelManifiesto(bytesManifiesto);
  /** @type {[archivo: string, huella: string][]} */
  const pendientes = [];
  for (const [archivo, huella] of entradas) {
    const guardado = await copia.match(urlDelPaquete(archivo));
    if (guardado && (await cuadraLaEntradaGuardada(guardado, huella))) {
      continue;
    }
    if (guardado) {
      await copia.delete(urlDelPaquete(archivo));
    }
    pendientes.push([archivo, huella]);
  }
  const manifiesto = { bytes: bytesManifiesto, entradas };
  const fallos = await guardarLoQueFalta(copia, manifiesto, pendientes, alGuardarElPrimerAnalisis);
  if (fallos.length) {
    console.warn(
      `Faro: la copia de los datos para usar sin conexión no está completa; faltan ${fallos.length}.`,
      fallos,
    );
    return false;
  }
  await copia.put(urlDelPaquete(MANIFIESTO), comoRespuesta(bytesManifiesto));
  return true;
}

let llenando = /** @type {Promise<boolean> | null} */ (null);
let revisionPendiente = false;
let revisionEnCurso = false;

const primerAnalisisDelIntento = /** @type {WeakMap<Promise<boolean>, Promise<boolean>>} */ (new WeakMap());

/** @param {boolean} [revisar] */
function prepararPaquete(revisar = false) {
  revisionPendiente ||= revisar && !revisionEnCurso;
  if (llenando) {
    return llenando;
  }
  /** @type {(guardado: boolean) => void} */
  let contarElPrimerAnalisis = () => {};
  const primerAnalisis = new Promise((resolver) => {
    contarElPrimerAnalisis = resolver;
  });
  const intento = (async () => {
    let completo = false;
    try {
      do {
        const revisarAhora = revisionPendiente;
        revisionPendiente = false;
        revisionEnCurso = revisarAhora;
        completo = await navigator.locks
          .request(COPIA_DEL_PAQUETE, () => llenarCopiaDelPaquete(revisarAhora, () => contarElPrimerAnalisis(true)))
          .catch((error) => {
            console.warn('Faro: no se ha podido guardar la copia de los datos para usar sin conexión.', error);
            return false;
          });
      } while (revisionPendiente);
      return completo;
    } finally {
      revisionEnCurso = false;
      anotarElPrimerAnalisis(null);
      llenando = null;
      contarElPrimerAnalisis(completo);
    }
  })();
  primerAnalisisDelIntento.set(intento, primerAnalisis);
  llenando = intento;
  return intento;
}

const paginasDelIntento = /** @type {WeakMap<Promise<boolean>, Set<string>>} */ (new WeakMap());

/**
 * @param {ExtendableMessageEvent['source']} cliente
 * @param {boolean} [revisar]
 * @returns {Promise<void>}
 */
async function responderPaquete(cliente, revisar = false) {
  const intento = prepararPaquete(revisar);
  const esperan = paginasDelIntento.get(intento) ?? new Set();
  paginasDelIntento.set(intento, esperan);
  const id = cliente && 'id' in cliente ? cliente.id : null;
  primerAnalisisDelIntento.get(intento)?.then((guardado) => {
    if (guardado) {
      cliente?.postMessage({ type: PRIMER_ANALISIS_DEL_PAQUETE, version: PAQUETE });
    }
  });
  if (id !== null && esperan.has(id)) {
    await intento;
    return;
  }
  if (id !== null) {
    esperan.add(id);
  }
  const recorrido = reponerLaEntradaDelRecorrido();
  const completo = await intento;
  if (completo && !self.registration.waiting) {
    await borrarPaquetesViejos();
  }
  const conElRecorrido = await recorrido;
  cliente?.postMessage({
    type: ESTADO_DEL_PAQUETE,
    version: PAQUETE,
    completo,
    ...(conElRecorrido ? {} : { faltaElRecorrido: true }),
  });
}

/**
 * @param {string} clave
 * @param {string} version
 * @returns {Promise<Response>}
 */
async function desdeLaCopiaDelPaquete(clave, version) {
  if (version === PAQUETE && llenando) {
    const delPrimerAnalisis = await delPrimerAnalisisGuardado(clave);
    if (delPrimerAnalisis) {
      return delPrimerAnalisis;
    }
    await llenando;
  }
  const nombre = PREFIJO_DEL_PAQUETE + version;
  if (!(await caches.has(nombre))) {
    return noEstaComprobado(clave);
  }
  const copia = await caches.open(nombre);
  const completa = await copia.match(urlDe(`paquete/${version}/${MANIFIESTO}`));
  return (completa && (await copia.match(clave))) || noEstaComprobado(clave);
}

export {
  cuadraLaEntradaGuardada,
  desdeLaCopiaDelPaquete,
  ESTADO_DEL_PAQUETE,
  LATIDO_MS,
  PREPARAR_PAQUETE,
  PROGRESO_DEL_PAQUETE,
  prepararPaquete,
  RUTA_DEL_PAQUETE,
  responderPaquete,
  sha256,
};
