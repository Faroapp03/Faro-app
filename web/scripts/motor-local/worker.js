import { urlDeGuion } from '../confianza.js';
import { CLAVES_RAIZ } from '../firmas/claves-raiz.js';
import { cuadraConElManifiesto } from '../firmas/manifiesto-firmado.js';
import { comprobarManifiestoNativo } from '../firmas/nativa.js';
import { inicioDelTramo, MEDIDAS, medirTramo } from '../marcas-de-tiempo.js';
import { AlmacenConFallo, AlmacenSinRespuesta, secretoDeFirma } from './secreto-firma.js';

const MOTOR = new URL('../../motor/src/plataforma/navegador/motor.js', import.meta.url).href;
const TRABAJADOR_DE_CURSOS = new URL('../../motor/src/plataforma/navegador/trabajador-de-cursos.js', import.meta.url);
const RAIZ = new URL('../../', import.meta.url);
const MANIFIESTO = new URL('firmas/manifiesto.json', RAIZ);
const FIRMA = new URL('firmas/manifiesto.firma.json', RAIZ);
const SONDA = new URL('motor/copia-comprobada.json', RAIZ);
/**
 * @typedef {'comprobado' | 'motor' | 'datos' | 'vectores' | 'clasificador'} FaseDeLaCarga
 * @type {ReadonlyMap<string, FaseDeLaCarga>}
 */
const FASE_DE_CADA_ARCHIVO = new Map([
  ['vectores-movil.json', 'vectores'],
  ['clasificador-movil.json', 'clasificador'],
]);

/**
 * @typedef {{ responder: (peticion: { url: string, method: string, headers: [string, string][],
 *   body: string | null }) => Promise<Response>, necesitaElResto: (url: string) => boolean,
 *   completar: () => Promise<void> }} MotorLocal
 * @typedef {{ crearMotorLocal: (base: URL, opciones: { secretoFirma?: CryptoKey,
 *   trabajadorDeCursos?: () => Worker }) => Promise<MotorLocal> }} ModuloDelMotor
 */
/**
 * @typedef {{ id: number, paquete: string, completo: boolean, url: string, method: string,
 *   headers: [string, string][], body: string | null }} PeticionAlMotor
 */

/** @type {Promise<MotorLocal> | null} */
let motor = null;
let paqueteCargado = '';
/**
 * @type {ReadonlyMap<string, string> | null}
 */
let vigentes = null;

let envueltas = false;
/**
 * @type {{ archivo: string, estado: number, ms: number }[]}
 */
let lecturas = [];
const RESPUESTA_BIEN = 200;
const LECTURAS_LENTAS = 3;
let intentos = 0;

class MotorQueNoCoincide extends Error {
  /** @override */
  name = 'MotorQueNoCoincide';
}

/** @param {FaseDeLaCarga} fase */
function contarFase(fase) {
  globalThis.postMessage({ fase });
}

/**
 * @param {Response} respuesta
 * @param {FaseDeLaCarga} fase
 * @returns {Response}
 */
function conAvisoAlAcabar(respuesta, fase) {
  if (!respuesta.body) {
    return respuesta;
  }
  const cuerpo = respuesta.body.pipeThrough(new TransformStream({ flush: () => contarFase(fase) }));
  return new Response(cuerpo, {
    status: respuesta.status,
    statusText: respuesta.statusText,
    headers: respuesta.headers,
  });
}

/**
 * @param {URL | string} url
 */
function leerCopia(url) {
  return fetch(url, {
    cache: 'no-cache',
    headers: { 'Cache-Control': 'no-cache, no-store' },
    mode: 'same-origin',
    redirect: 'error',
  });
}

/** @param {URL | string} url */
async function bytesDe(url) {
  const respuesta = await leerCopia(url);
  if (!respuesta.ok) {
    throw new Error(`${url}: ${respuesta.status}`);
  }
  return new Uint8Array(await respuesta.arrayBuffer());
}

/** @param {string} url */
function rutaEnLaWeb(url) {
  const direccion = new URL(url, RAIZ);
  return direccion.origin === RAIZ.origin && direccion.pathname.startsWith(RAIZ.pathname)
    ? direccion.pathname.slice(RAIZ.pathname.length)
    : null;
}

function envolverLecturasDelPaquete() {
  if (envueltas) {
    return;
  }
  envueltas = true;
  const leer = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (entrada, opciones) => {
    const ruta = rutaEnLaWeb(entrada instanceof Request ? entrada.url : String(entrada));
    if (!ruta?.startsWith('paquete/')) {
      return leer(entrada, opciones);
    }
    const inicio = performance.now();
    const archivo = ruta.split('/').at(-1) ?? ruta;
    try {
      const respuesta = await leer(entrada, opciones);
      lecturas.push({ archivo, estado: respuesta.status, ms: Math.round(performance.now() - inicio) });
      return respuesta.ok ? lecturaDelPaquete(ruta, respuesta) : respuesta;
    } catch (error) {
      lecturas.push({ archivo, estado: 0, ms: Math.round(performance.now() - inicio) });
      throw error;
    }
  };
}

/**
 * @param {string} ruta
 * @param {Response} respuesta
 * @returns {Promise<Response>}
 */
async function lecturaDelPaquete(ruta, respuesta) {
  const fase = FASE_DE_CADA_ARCHIVO.get(ruta.split('/').at(-1) ?? '');
  if (vigentes === null) {
    return fase ? conAvisoAlAcabar(respuesta, fase) : respuesta;
  }
  const inicio = inicioDelTramo();
  const bytes = new Uint8Array(await respuesta.arrayBuffer());
  cuadraConElManifiesto(vigentes, ruta, bytes);
  medirTramo(MEDIDAS.comprobarLectura, inicio, { archivo: ruta.split('/').at(-1) ?? ruta });
  if (fase) {
    contarFase(fase);
  }
  return new Response(bytes, { status: respuesta.status, headers: respuesta.headers });
}

/**
 * @param {ReadonlyMap<string, string>} archivos
 */
function protegerLecturasDelPaquete(archivos) {
  vigentes = archivos;
  envolverLecturasDelPaquete();
}

/**
 * @param {string} paquete
 */
async function comprobarLoQueSeUsa(paquete) {
  if (!CLAVES_RAIZ.length) {
    return;
  }
  const version = new URL(paquete).pathname.split('/').filter(Boolean).at(-1) ?? '';
  const [bytes, firma] = await Promise.all([bytesDe(MANIFIESTO), bytesDe(FIRMA)]);
  /** @type {unknown} */
  const firmaLeida = JSON.parse(new TextDecoder().decode(firma));
  const archivos = await comprobarManifiestoNativo(bytes, firmaLeida, { paquete: version });
  const delMotor = [...archivos.keys()].filter((ruta) => ruta.startsWith('motor/'));
  await Promise.all(
    delMotor.map(async (ruta) => cuadraConElManifiesto(archivos, ruta, await bytesDe(new URL(ruta, RAIZ)))),
  );
  protegerLecturasDelPaquete(archivos);
}

async function comprobarCopiaComprobada() {
  /** @param {unknown} [causa] */
  const noEstaListo = (causa) =>
    new Error('El motor del dispositivo no está listo: no hay service worker que sirva la copia comprobada', {
      cause: causa,
    });
  try {
    const respuesta = await leerCopia(SONDA);
    /** @type {unknown} */
    const sonda = respuesta.ok ? await respuesta.json() : null;
    if (typeof sonda === 'object' && sonda !== null && 'version' in sonda && typeof sonda.version === 'string') {
      return;
    }
  } catch (error) {
    throw noEstaListo(error);
  }
  throw noEstaListo();
}

/**
 * @returns {Promise<boolean>}
 */
async function algoNoCoincide() {
  try {
    const respuesta = await leerCopia(SONDA);
    /** @type {unknown} */
    const sonda = respuesta.ok ? await respuesta.json() : null;
    return typeof sonda === 'object' && sonda !== null && 'noCoincide' in sonda && sonda.noCoincide === true;
  } catch {
    return false;
  }
}

/**
 * @param {string} paquete
 * @returns {Promise<MotorLocal>}
 */
async function cargar(paquete) {
  const inicio = inicioDelTramo();
  await comprobarCopiaComprobada();
  medirTramo(MEDIDAS.sonda, inicio);
  try {
    return await cargarComprobado(paquete);
  } catch (error) {
    throw (await algoNoCoincide())
      ? new MotorQueNoCoincide('El motor del dispositivo no es el de esta versión', { cause: error })
      : error;
  }
}

/**
 * @param {string} paquete
 * @returns {Promise<MotorLocal>}
 */
async function cargarComprobado(paquete) {
  const inicioDeLasFirmas = inicioDelTramo();
  await comprobarLoQueSeUsa(paquete);
  medirTramo(MEDIDAS.firmas, inicioDeLasFirmas);
  envolverLecturasDelPaquete();
  contarFase('comprobado');
  const inicioDelImport = inicioDelTramo();
  /** @type {[ModuloDelMotor, CryptoKey | undefined]} */
  const [{ crearMotorLocal }, secretoFirma] = await Promise.all([import(MOTOR), secretoDeFirma()]);
  medirTramo(MEDIDAS.importarMotor, inicioDelImport);
  const trabajadorDeCursos = () => new Worker(urlDeGuion(TRABAJADOR_DE_CURSOS), { type: 'module' });
  contarFase('motor');
  const inicioDelMotor = inicioDelTramo();
  const creado = await crearMotorLocal(new URL(paquete), {
    trabajadorDeCursos,
    ...(secretoFirma === undefined ? {} : { secretoFirma }),
  });
  medirTramo(MEDIDAS.crearMotor, inicioDelMotor);
  contarFase('datos');
  return creado;
}

/**
 * @param {string} paquete
 * @returns {Promise<MotorLocal>}
 */
function motorDe(paquete) {
  if (!motor || paquete !== paqueteCargado) {
    paqueteCargado = paquete;
    intentos += 1;
    lecturas = [];
    const inicio = performance.now();
    /** @type {Promise<MotorLocal>} */
    const esta = cargar(paquete).catch((error) => {
      if (motor === esta) {
        motor = null;
      }
      const fallidas = lecturas.filter(({ estado }) => estado !== RESPUESTA_BIEN);
      const lentas = [...lecturas].sort((a, b) => b.ms - a.ms).slice(0, LECTURAS_LENTAS);
      console.warn(
        `Faro: el intento ${intentos} de cargar el motor ha fallado a los ${Math.round(performance.now() - inicio)} ms.`,
        { lecturas: lecturas.length, fallidas, lentas },
      );
      throw error;
    });
    motor = esta;
  }
  return motor;
}

/**
 * @param {number} id
 * @param {unknown} error
 */
function falloParaLaPagina(id, error) {
  if (error instanceof MotorQueNoCoincide) {
    return { id, fallo: true, noCoincide: true };
  }
  const sinClave = error instanceof AlmacenSinRespuesta || error instanceof AlmacenConFallo;
  return sinClave ? { id, fallo: true, sinClave: true } : { id, fallo: true };
}

/**
 * @param {PeticionAlMotor} peticion
 */
async function responder({ id, paquete, completo, url, method, headers, body }) {
  try {
    const creado = await motorDe(paquete);
    if (!completo && creado.necesitaElResto(url)) {
      globalThis.postMessage({ id, faltaElResto: true });
      return;
    }
    const { responder: api } = creado;
    const inicioDelCalculo = inicioDelTramo();
    const respuesta = await api({ url, method, headers, body });
    const ruta = new URL(url).pathname;
    medirTramo(MEDIDAS.calculo, inicioDelCalculo, { ruta });
    const inicioDeLaEntrega = inicioDelTramo();
    const texto = await respuesta.text();
    globalThis.postMessage({ id, status: respuesta.status, headers: [...respuesta.headers], body: texto });
    medirTramo(MEDIDAS.entrega, inicioDeLaEntrega, { ruta });
    if (completo) {
      completarEnSegundoPlano(creado);
    }
  } catch (error) {
    console.warn('Faro: el motor del dispositivo no ha podido responder.', error);
    globalThis.postMessage(falloParaLaPagina(id, error));
  }
}

/**
 * @param {MotorLocal} creado
 */
function completarEnSegundoPlano(creado) {
  creado.completar().catch((error) => {
    console.warn('Faro: el resto del paquete no se ha podido cargar; se intentará otra vez cuando haga falta.', error);
  });
}

globalThis.addEventListener('message', (/** @type {MessageEvent<PeticionAlMotor>} */ evento) => responder(evento.data));
