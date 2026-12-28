const BASE_DE_DATOS = 'faro-motor-local';
const ALMACEN = 'claves';
const CLAVE = 'secreto-firma';
const VERSION_DE_LA_BASE = 1;
/** @type {HmacKeyGenParams} */
const ALGORITMO = { name: 'HMAC', hash: 'SHA-256' };
/** @type {readonly KeyUsage[]} */
const USOS = Object.freeze(['sign', 'verify']);
const SAL_DEL_TEXTO = 'faro/firma/v1';
const MIN_BYTES_DEL_TEXTO = 32;
const ESPERA_DEL_BORRADO_MS = 2000;
const ESPERA_DEL_ALMACEN_MS = 15_000;

export class AlmacenSinRespuesta extends Error {
  /** @override */
  name = 'AlmacenSinRespuesta';
}

export class AlmacenConFallo extends Error {
  /** @override */
  name = 'AlmacenConFallo';
}

/**
 * @type {Promise<CryptoKey | undefined> | null}
 */
let enCurso = null;

/**
 * @template T
 * @param {IDBRequest<T>} peticion
 * @returns {Promise<T>}
 */
function comoPromesa(peticion) {
  return new Promise((resolver, rechazar) => {
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => rechazar(peticion.error);
  });
}

/** @returns {Promise<IDBDatabase>} */
async function abrir() {
  const peticion = indexedDB.open(BASE_DE_DATOS, VERSION_DE_LA_BASE);
  peticion.onupgradeneeded = () => peticion.result.createObjectStore(ALMACEN);
  const base = await comoPromesa(peticion);
  base.onversionchange = () => base.close();
  return base;
}

/**
 * @returns {Promise<void>}
 */
export function borrarSecretoDeFirma() {
  return new Promise((resolver, rechazar) => {
    const peticion = indexedDB.deleteDatabase(BASE_DE_DATOS);
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let espera;
    const terminar = () => {
      clearTimeout(espera);
      resolver();
    };
    peticion.onsuccess = terminar;
    peticion.onerror = () => {
      clearTimeout(espera);
      rechazar(new Error('No se ha podido borrar la clave del dispositivo'));
    };
    peticion.onblocked = () => {
      espera = setTimeout(() => rechazar(new Error('La clave del dispositivo sigue bloqueada')), ESPERA_DEL_BORRADO_MS);
    };
  });
}

/** @returns {Promise<CryptoKey>} */
function claveNueva() {
  return crypto.subtle.generateKey(ALGORITMO, false, USOS);
}

/**
 * @param {unknown} valor
 * @returns {boolean}
 */
function esTextoSinSecreto(valor) {
  return typeof valor === 'string' && new TextEncoder().encode(valor).length < MIN_BYTES_DEL_TEXTO;
}

/**
 * @param {string} texto
 * @returns {Promise<CryptoKey>}
 */
async function claveDelTexto(texto) {
  const codificador = new TextEncoder();
  const sal = await crypto.subtle.importKey('raw', codificador.encode(SAL_DEL_TEXTO), ALGORITMO, false, ['sign']);
  const prk = new Uint8Array(await crypto.subtle.sign('HMAC', sal, codificador.encode(texto)));
  try {
    return await crypto.subtle.importKey('raw', prk, ALGORITMO, false, USOS);
  } finally {
    prk.fill(0);
  }
}

/**
 * @returns {Promise<CryptoKey | undefined>}
 */
export function secretoDeFirma() {
  if (!enCurso) {
    const esta = leerOGuardar();
    enCurso = esta;
    const soltar = () => {
      if (enCurso === esta) {
        enCurso = null;
      }
    };
    esta.then(soltar, soltar);
  }
  const operacion = enCurso;
  return new Promise((resolver, rechazar) => {
    const plazo = setTimeout(
      () => rechazar(new AlmacenSinRespuesta('El almacenamiento no ha contestado al leer o guardar la clave de firma')),
      ESPERA_DEL_ALMACEN_MS,
    );
    operacion.then(resolver, rechazar).finally(() => clearTimeout(plazo));
  });
}

/**
 * @returns {Promise<CryptoKey | undefined>}
 */
async function leerOGuardar() {
  /** @type {IDBDatabase} */
  let base;
  try {
    base = await abrir();
  } catch (error) {
    throw new AlmacenConFallo('El almacenamiento no ha dejado abrir la base de la clave de firma', { cause: error });
  }
  try {
    const leida = await comoPromesa(base.transaction(ALMACEN, 'readonly').objectStore(ALMACEN).get(CLAVE));
    if (leida instanceof CryptoKey) {
      return leida;
    }
    if (leida !== undefined && typeof leida !== 'string') {
      throw new Error('Lo guardado como clave de firma no es una clave ni un texto');
    }
    const propuesta =
      typeof leida === 'string' && !esTextoSinSecreto(leida) ? await claveDelTexto(leida) : await claveNueva();
    const transaccion = base.transaction(ALMACEN, 'readwrite');
    const confirmada = confirmacionDe(transaccion);
    const almacen = transaccion.objectStore(ALMACEN);
    const guardada = await comoPromesa(almacen.get(CLAVE));
    if (guardada instanceof CryptoKey) {
      return guardada;
    }
    if (guardada !== leida) {
      throw new Error('La clave de firma guardada ha cambiado entre la lectura y la escritura');
    }
    return await guardar({ almacen, confirmada }, propuesta, leida);
  } catch (error) {
    throw new AlmacenConFallo('No se ha podido leer o guardar la clave de firma', { cause: error });
  } finally {
    base.close();
  }
}

/**
 * @param {IDBTransaction} transaccion
 * @returns {Promise<void>}
 */
function confirmacionDe(transaccion) {
  /** @type {Promise<void>} */
  const confirmada = new Promise((resolver, rechazar) => {
    transaccion.oncomplete = () => resolver();
    transaccion.onabort = () => rechazar(transaccion.error ?? new Error('La transacción de la clave se ha abortado'));
  });
  confirmada.catch(() => {});
  return confirmada;
}

/**
 * @param {{ almacen: IDBObjectStore, confirmada: Promise<void> }} escritura
 * @param {CryptoKey} propuesta
 * @param {string | undefined} guardada
 * @returns {Promise<CryptoKey | undefined>}
 */
async function guardar({ almacen, confirmada }, propuesta, guardada) {
  try {
    await comoPromesa(almacen.put(propuesta, CLAVE));
    await confirmada;
    return propuesta;
  } catch {
    return guardada === undefined || esTextoSinSecreto(guardada) ? undefined : propuesta;
  }
}
