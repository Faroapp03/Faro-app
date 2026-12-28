import './copia.js';
import {
  BASE,
  COPIA,
  ENTRADA_DEL_RECORRIDO,
  GUARDABLES,
  HUELLAS_DE_LA_COPIA,
  HUELLAS_DE_PAGINAS,
  REDUCIDAS,
  SIN_CONEXION,
  urlDe,
} from './catalogo.js';
import {
  anotarEscrituraEnLaCopia,
  deEstaVersion,
  HuellaQueNoCoincide,
  marcadaPorElAcceso,
  modoDeLaCopia,
  noSirveComoCopia,
  siEstaProtegido,
} from './copia.js';
import { anotarElRecorrido, estadoDelRecorrido, modoDeLaInstalacion } from './modo.js';
import { cuadraLaEntradaGuardada } from './paquete.js';
import { paginaDeLaRuta, rutaFueraDeLaCopia } from './politica.js';
import { disponibilidadSecciones, HTTP_SECCIONES, PRIMER_FALLO_DEL_SERVIDOR, paginaDeEstado } from './secciones.js';

/** @param {Request} peticion */
function exigeOriginal(peticion) {
  const directivas = peticion.headers?.get('cache-control') ?? '';
  return directivas.split(',').some((valor) => valor.trim().toLowerCase() === 'no-transform');
}

/**
 * @param {Cache} copia
 * @param {string} clave
 * @param {Request} peticion
 * @returns {Promise<Response | undefined>}
 */
async function buscarEnLaCopia(copia, clave, peticion) {
  const guardada = await guardadaQueCuadra(copia, clave);
  const reducida = REDUCIDAS.get(clave);
  if (guardada || !reducida || exigeOriginal(peticion)) {
    return guardada;
  }
  return guardadaQueCuadra(copia, reducida);
}

/**
 * @param {Cache} copia
 * @param {string} clave
 * @returns {Promise<Response | undefined>}
 */
async function guardadaQueCuadra(copia, clave) {
  const guardada = await copia.match(clave);
  const huella = HUELLAS_DE_LA_COPIA.get(clave);
  if (!guardada || huella === undefined) {
    return guardada;
  }
  const servida = guardada.clone();
  if (await cuadraLaEntradaGuardada(guardada, huella)) {
    return servida;
  }
  console.warn(`Faro: ${clave} ha cambiado en la copia sin conexión; se descarta y se pide a la red.`);
  await copia.delete(clave);
  anotarEscrituraEnLaCopia();
  return undefined;
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function esFalloDeLaRed(error) {
  return typeof error === 'object' && error !== null && FALLOS_ESPERADOS.has(nombreDelError(error));
}
const FALLOS_ESPERADOS = new Set(['FalloDeLaRed', 'HuellaQueNoCoincide', 'RespuestaQueNoSirve']);
const RECHAZOS_DE_LA_RED = new Set(['TypeError', 'AbortError', 'TimeoutError']);

/** @param {unknown} error */
const nombreDelError = (error) =>
  typeof error === 'object' && error !== null ? String(Reflect.get(error, 'name')) : '';

class FalloDeLaRed extends Error {
  /** @param {unknown} causa */
  constructor(causa) {
    super('La red no ha contestado.', { cause: causa });
    this.name = 'FalloDeLaRed';
  }
}

/**
 * @param {RequestInfo} peticion
 * @param {RequestInit} [opciones]
 * @returns {Promise<Response>}
 */
async function pedirALaRed(peticion, opciones) {
  try {
    return await fetch(peticion, opciones);
  } catch (error) {
    throw RECHAZOS_DE_LA_RED.has(nombreDelError(error)) ? new FalloDeLaRed(error) : error;
  }
}

/**
 * @param {Response} respuesta
 * @returns {Promise<Response>}
 */
async function leerDeLaRed(respuesta) {
  /** @type {ArrayBuffer} */
  let bytes;
  try {
    bytes = await respuesta.arrayBuffer();
  } catch (error) {
    throw RECHAZOS_DE_LA_RED.has(nombreDelError(error)) ? new FalloDeLaRed(error) : error;
  }
  return new Response(bytes, {
    status: respuesta.status,
    statusText: respuesta.statusText,
    headers: respuesta.headers,
  });
}

class RespuestaQueNoSirve extends Error {
  /** @param {string} mensaje @param {unknown} [causa] */
  constructor(mensaje, causa) {
    super(mensaje, { cause: causa });
    this.name = 'RespuestaQueNoSirve';
  }
}

/**
 * @param {Cache} copia
 * @param {string} clave
 * @param {boolean} navegacion
 * @param {Request} peticion
 * @returns {Promise<Response>}
 */
async function desdeLaCopia(copia, clave, navegacion, peticion) {
  const guardada = await buscarEnLaCopia(copia, clave, peticion);
  if (guardada) {
    return guardada;
  }
  if (navegacion) {
    return paginaSinConexion(copia);
  }
  return new Response('Recurso no disponible sin conexión.', {
    status: 503,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

/**
 * @param {FetchEvent} evento
 * @param {string} clave
 * @param {boolean} navegacion
 * @returns {Promise<Response>}
 */
async function responderDesdeLaCopia(evento, clave, navegacion) {
  const copia = await caches.open(COPIA);
  return (await guardadaQueCuadra(copia, clave)) ?? responder(evento, clave, navegacion);
}

/**
 * @param {FetchEvent} evento
 * @param {URL} url
 * @returns {Promise<Response>}
 */
async function responderEntradaDelRecorrido(evento, url) {
  const peticion = evento.request;
  const real = !rutaFueraDeLaCopia(url.pathname.slice(BASE.pathname.length));
  try {
    const respuesta = await pedirALaRed(peticion);
    if (real) {
      evento.waitUntil(guardarLaEntradaDelRecorrido(respuesta.clone()));
    }
    return respuesta;
  } catch (error) {
    if (nombreDelError(error) !== 'FalloDeLaRed') {
      throw error;
    }
  }
  if ((await modoDeLaInstalacion(await caches.open(COPIA))) !== 'publica') {
    return paginaDeEstado(HTTP_SECCIONES.noDisponible, 'acceso-sin-conexion');
  }
  if (!real) {
    return paginaSinConexion(await caches.open(COPIA));
  }
  if ((await estadoDelRecorrido()) === 'protegido') {
    return paginaDeEstado(HTTP_SECCIONES.noDisponible, 'acceso-sin-conexion');
  }
  return responderSeccion(urlDe(ENTRADA_DEL_RECORRIDO), 'recorrido', true);
}

/**
 * @param {Response} respuesta
 * @returns {Promise<void>}
 */
async function guardarLaEntradaDelRecorrido(respuesta) {
  const clave = urlDe(ENTRADA_DEL_RECORRIDO);
  if (!GUARDABLES.has(clave) || (await siEstaProtegido(respuesta))) {
    return;
  }
  if (respuesta.status !== HTTP_SECCIONES.correcto || noSirveComoCopia(clave, respuesta)) {
    return;
  }
  const copia = await caches.open(COPIA);
  if ((await estadoDelRecorrido()) !== 'protegido' && (await guardadaQueCuadra(copia, clave))) {
    return;
  }
  if (await guardarSiEsDeEstaVersion(copia, clave, respuesta)) {
    await anotarElRecorrido('activo');
  }
}

/**
 * @param {Cache} copia
 * @returns {Promise<Response>}
 */
async function paginaSinConexion(copia) {
  return (await guardadaQueCuadra(copia, SIN_CONEXION)) ?? paginaDeEstado(HTTP_SECCIONES.noDisponible, 'sin-conexion');
}

/**
 * @param {string} clave
 */
async function descargarPaginaSeccion(clave) {
  const pagina = HUELLAS_DE_PAGINAS.has(clave) ? new URL(clave).pathname.slice(BASE.pathname.length) : undefined;
  const modo = pagina === undefined ? 'reload' : modoDeLaCopia(pagina);
  const respuesta = await pedirALaRed(new Request(clave, { cache: modo, redirect: 'manual' }));
  if (respuesta.status !== HTTP_SECCIONES.correcto || marcadaPorElAcceso(respuesta)) {
    return respuesta;
  }
  const archivo = pagina ?? paginaDelAlias(clave);
  const leida = await leerDeLaRed(respuesta);
  return deEstaVersion(archivo, leida).catch((error) => {
    throw error?.constructor === Error ? new RespuestaQueNoSirve(error.message, error) : error;
  });
}

/**
 * @param {string} clave
 * @returns {string}
 */
function paginaDelAlias(clave) {
  const pagina = paginaDeLaRuta(`/${new URL(clave).pathname.slice(BASE.pathname.length)}`);
  if (pagina === undefined) {
    throw new RespuestaQueNoSirve(`${clave}: el alias no nombra ninguna página de una sección`);
  }
  return pagina.slice(1);
}

/**
 * @param {Cache} copia
 * @param {string} clave
 * @param {unknown} error
 * @param {boolean} navegacion
 * @returns {Promise<Response>}
 */
async function paginaDelFallo(copia, clave, error, navegacion) {
  if (!esFalloDeLaRed(error)) {
    throw error;
  }
  console.warn(`Faro: ${clave} no se ha podido traer de la red.`, error);
  if (nombreDelError(error) !== 'FalloDeLaRed') {
    return paginaDeEstado(HTTP_SECCIONES.noDisponible, 'otra-version');
  }
  return navegacion ? paginaSinConexion(copia) : paginaDeEstado(HTTP_SECCIONES.noDisponible, 'sin-conexion');
}

/**
 * @param {string} clave
 * @param {import('../administracion/secciones-web.js').IdSeccionPublica} seccion
 * @param {boolean} [navegacion]
 */
async function responderSeccion(clave, seccion, navegacion = false) {
  const politica = await disponibilidadSecciones();
  if (politica.fallo || !politica.documento) {
    return paginaDeEstado(HTTP_SECCIONES.noDisponible, 'no-comprobada');
  }
  if (!politica.documento.secciones[seccion]) {
    return paginaDeEstado(HTTP_SECCIONES.retirada, 'retirada');
  }
  const copia = await caches.open(COPIA);
  const guardada = await guardadaQueCuadra(copia, clave);
  if (guardada) {
    return guardada;
  }
  /** @type {Response} */
  let respuesta;
  try {
    respuesta = await descargarPaginaSeccion(clave);
  } catch (error) {
    return paginaDelFallo(copia, clave, error, navegacion);
  }
  if (respuesta.status !== HTTP_SECCIONES.correcto || marcadaPorElAcceso(respuesta)) {
    await anotarSiEsLaEntrada(clave, respuesta);
    return respuesta;
  }
  const ultima = await disponibilidadSecciones();
  if (ultima.fallo || !ultima.documento) {
    return paginaDeEstado(HTTP_SECCIONES.noDisponible, 'no-comprobada');
  }
  if (!ultima.documento.secciones[seccion]) {
    return paginaDeEstado(HTTP_SECCIONES.retirada, 'retirada');
  }
  await copia.put(clave, respuesta.clone()).catch(() => undefined);
  anotarEscrituraEnLaCopia();
  await anotarSiEsLaEntrada(clave, respuesta);
  return respuesta;
}

/**
 * @param {string} clave
 * @param {Response} respuesta
 */
async function anotarSiEsLaEntrada(clave, respuesta) {
  if (clave !== urlDe(ENTRADA_DEL_RECORRIDO)) {
    return;
  }
  if (!(await siEstaProtegido(respuesta)) && respuesta.status === HTTP_SECCIONES.correcto) {
    await anotarElRecorrido('activo');
  }
}

/**
 * @param {FetchEvent} evento
 * @param {string} clave
 * @param {boolean} navegacion
 * @returns {Promise<Response>}
 */
async function responder(evento, clave, navegacion) {
  const copia = await caches.open(COPIA);
  if (GUARDABLES.has(clave) && sinConexionDeclarada()) {
    return desdeLaCopia(copia, clave, navegacion, evento.request);
  }
  const guardable = GUARDABLES.has(clave) && !navegacion;
  const modo = guardable ? modoDeLaCopia(clave.slice(BASE.href.length)) : undefined;
  /** @type {Response} */
  let respuesta;
  try {
    respuesta = await pedirALaRed(evento.request, modo ? { cache: modo } : undefined);
  } catch (error) {
    if (!esFalloDeLaRed(error)) {
      throw error;
    }
    return desdeLaCopia(copia, clave, navegacion, evento.request);
  }
  if (guardable && !noSirveComoCopia(clave, respuesta)) {
    evento.waitUntil(guardarSiEsDeEstaVersion(copia, clave, respuesta.clone()));
  }
  if (respuesta.status >= PRIMER_FALLO_DEL_SERVIDOR) {
    return (await buscarEnLaCopia(copia, clave, evento.request)) ?? respuesta;
  }
  return respuesta;
}

/**
 * @returns {boolean}
 */
function sinConexionDeclarada() {
  return self.navigator.onLine === false;
}

/**
 * @param {Cache} copia
 * @param {string} clave
 * @param {Response} respuesta
 * @returns {Promise<boolean>}
 */
async function guardarSiEsDeEstaVersion(copia, clave, respuesta) {
  /** @type {Response} */
  let comprobada;
  try {
    comprobada = await deEstaVersion(clave.slice(BASE.href.length), respuesta);
  } catch (error) {
    if (!(error instanceof HuellaQueNoCoincide) && error?.constructor !== Error) {
      throw error;
    }
    console.warn(`Faro: ${error.message}; no se guarda en la copia sin conexión.`);
    return false;
  }
  const guardada = await copia.put(clave, comprobada).then(
    () => true,
    () => false,
  );
  anotarEscrituraEnLaCopia();
  return guardada;
}

export { responderDesdeLaCopia, responderEntradaDelRecorrido, responderSeccion };
