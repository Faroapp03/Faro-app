import './secciones.js';
import {
  COMPLEMENTARIOS,
  COPIA,
  ENTRADA_DEL_RECORRIDO,
  HUELLAS_DE_LA_COPIA,
  HUELLAS_DE_PAGINAS,
  IMPRESCINDIBLES,
  PREFIJO,
  urlDe,
} from './catalogo.js';
import { bytesDe, sinPararse } from './descarga.js';
import {
  anotarElRecorrido,
  anotarModoAlInstalar,
  estadoDelRecorrido,
  modoDeLaInstalacion,
  PLAZO_DE_LA_CONSULTA_MS,
} from './modo.js';
import { COPIA_DEL_ESTADO } from './no-coincide.js';
import { cuadraLaEntradaGuardada, sha256 } from './paquete.js';
import { disponibilidadSecciones, HTTP_SECCIONES, seccionDeLaClave } from './secciones.js';

/**
 * @typedef {{ message?: string } | null | undefined} ConMensaje
 */

const CARPETAS_CON_HUELLA = ['js/', 'motor/trozos/'];
const NOMBRE_CON_HUELLA = /^[a-z0-9-]+-(?:[0-9a-f]{16}|[A-Z2-7]{8})\.js$/;
/** @param {string} archivo */
function conHuellaEnElNombre(archivo) {
  const carpeta = CARPETAS_CON_HUELLA.find((publica) => archivo.startsWith(publica));
  return carpeta !== undefined && NOMBRE_CON_HUELLA.test(archivo.slice(carpeta.length));
}

/**
 * @param {string} archivo
 * @returns {RequestCache}
 */
const modoDeLaCopia = (archivo) => (conHuellaEnElNombre(archivo) ? 'default' : 'reload');

/**
 * @param {string} archivo
 * @param {RequestCache} [modo]
 * @returns {Request}
 */
const peticionDeCopia = (archivo, modo = modoDeLaCopia(archivo)) => new Request(urlDe(archivo), { cache: modo });

/**
 * @param {Response} respuesta
 * @returns {boolean}
 */
const marcadaPorElAcceso = (respuesta) => respuesta.headers.has('x-faro-recorrido');

/**
 * @param {Response} respuesta
 * @returns {Promise<boolean>}
 */
async function siEstaProtegido(respuesta) {
  if (!marcadaPorElAcceso(respuesta)) {
    return false;
  }
  await anotarElRecorrido('protegido');
  if (await (await caches.open(COPIA)).delete(urlDe(ENTRADA_DEL_RECORRIDO))) {
    anotarEscrituraEnLaCopia();
  }
  return true;
}

/**
 * @param {string} direccion
 * @param {Response} respuesta
 * @returns {string}
 */
function noSirveComoCopia(direccion, respuesta) {
  const tipo = respuesta.headers.get('content-type') ?? '';
  const paginaPorOtroArchivo = !new URL(direccion).pathname.endsWith('.html') && tipo.startsWith('text/html');
  const marcada = marcadaPorElAcceso(respuesta);
  if (respuesta.ok && !respuesta.redirected && !paginaPorOtroArchivo && !marcada) {
    return '';
  }
  const como = `${respuesta.redirected ? ' tras una redirección' : ''}${marcada ? ' del acceso al recorrido' : ''}`;
  return `${respuesta.status}${como} ${tipo}`;
}

class HuellaQueNoCoincide extends Error {
  /** @param {string} archivo */
  constructor(archivo) {
    super(`${archivo}: no coincide con su huella`);
    this.name = 'HuellaQueNoCoincide';
    this.archivo = archivo;
  }
}

/**
 * @param {string} archivo
 * @param {() => void} [alRecibir]
 * @returns {Promise<Response>}
 */
async function respuestaParaLaCopia(archivo, alRecibir) {
  const modo = modoDeLaCopia(archivo);
  try {
    return await respuestaComprobada(archivo, modo, alRecibir);
  } catch (error) {
    if (!(error instanceof HuellaQueNoCoincide) || modo === 'reload') {
      throw error;
    }
    return respuestaComprobada(archivo, 'reload', alRecibir);
  }
}

/**
 * @param {string} archivo
 * @param {RequestCache} modo
 * @param {() => void} [alRecibir]
 * @returns {Promise<Response>}
 */
function respuestaComprobada(archivo, modo, alRecibir) {
  return sinPararse(
    archivo,
    async (signal, recibido) => {
      const respuesta = await fetch(peticionDeCopia(archivo, modo), { signal });
      recibido();
      const entrada = archivo === ENTRADA_DEL_RECORRIDO;
      if (entrada) {
        await siEstaProtegido(respuesta);
      }
      const motivo = noSirveComoCopia(urlDe(archivo), respuesta);
      if (motivo) {
        throw new Error(`${archivo}: ${motivo}`);
      }
      const comprobada = await deEstaVersion(archivo, respuesta, recibido);
      if (entrada) {
        await anotarElRecorrido('activo');
      }
      return comprobada;
    },
    alRecibir,
  );
}

/**
 * @param {string} archivo
 * @param {Response} respuesta
 * @param {() => void} [alRecibir]
 * @returns {Promise<Response>}
 */
async function deEstaVersion(archivo, respuesta, alRecibir) {
  const huella = HUELLAS_DE_LA_COPIA.get(urlDe(archivo));
  if (huella === undefined) {
    throw new Error(`${archivo}: no tiene huella de esta versión`);
  }
  if (
    HUELLAS_DE_PAGINAS.has(urlDe(archivo)) &&
    respuesta.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'text/html'
  ) {
    throw new Error(`${archivo}: no es una página HTML`);
  }
  const bytes = await bytesDe(respuesta, alRecibir);
  if ((await sha256(bytes)) !== huella) {
    throw new HuellaQueNoCoincide(archivo);
  }
  return new Response(bytes, { status: respuesta.status, headers: cabecerasDeLaCopia(respuesta) });
}

const CABECERAS_DEL_TRANSPORTE = ['content-encoding', 'content-length'];

/**
 * @param {Response} respuesta
 * @returns {Headers}
 */
function cabecerasDeLaCopia(respuesta) {
  const cabeceras = new Headers(respuesta.headers);
  for (const nombre of CABECERAS_DEL_TRANSPORTE) {
    cabeceras.delete(nombre);
  }
  return cabeceras;
}

const PETICIONES_A_LA_VEZ = 6;
const SUFIJO_PROVISIONAL = ':provisional';

/**
 * @param {readonly string[]} elementos
 * @param {number} aLaVez
 * @param {(elemento: string) => Promise<void>} tarea
 * @returns {Promise<void>}
 */
async function enTandas(elementos, aLaVez, tarea) {
  const cola = [...elementos];
  /** @type {{ error: unknown } | undefined} */
  let primerFallo;
  const trabajar = async () => {
    for (let siguiente = cola.shift(); siguiente !== undefined; siguiente = cola.shift()) {
      try {
        await tarea(siguiente);
      } catch (error) {
        cola.length = 0;
        primerFallo ??= { error };
      }
    }
  };
  await Promise.all(Array.from({ length: aLaVez }, trabajar));
  if (primerFallo) {
    throw primerFallo.error;
  }
}

const escriturasEnLaCopia = { cuenta: 0 };
function anotarEscrituraEnLaCopia() {
  escriturasEnLaCopia.cuenta += 1;
}

/**
 * @param {Cache} copia
 * @param {string} archivo
 * @returns {Promise<void>}
 */
async function guardarUno(copia, archivo) {
  await copia.put(urlDe(archivo), await respuestaParaLaCopia(archivo));
  anotarEscrituraEnLaCopia();
}

async function guardarCopia() {
  const imprescindibles = await imprescindiblesDeEstaVersion();
  const provisional = `${COPIA}${SUFIJO_PROVISIONAL}`;
  await caches.delete(provisional);
  const enCurso = await caches.open(provisional);
  let definitivaNueva = true;
  try {
    await enTandas(imprescindibles, PETICIONES_A_LA_VEZ, async (archivo) => {
      const respuesta = await respuestaParaLaCopia(archivo);
      if (archivo === 'inicio.html') {
        await anotarModoAlInstalar(respuesta);
      }
      await enCurso.put(urlDe(archivo), respuesta);
    });
    definitivaNueva = !(await caches.has(COPIA));
    const definitiva = await caches.open(COPIA);
    await enTandas(imprescindibles, PETICIONES_A_LA_VEZ, async (archivo) => {
      if (!definitivaNueva && (await definitiva.match(urlDe(archivo)))) {
        return;
      }
      await definitiva.put(urlDe(archivo), /** @type {Response} */ (await enCurso.match(urlDe(archivo))));
      anotarEscrituraEnLaCopia();
    }).catch(async (error) => {
      if (definitivaNueva) {
        await caches.delete(COPIA);
        anotarEscrituraEnLaCopia();
      }
      throw error;
    });
  } finally {
    await caches.delete(provisional);
  }
  const copia = await caches.open(COPIA);
  /** @type {unknown[]} */
  const faltan = [];
  await enTandas(COMPLEMENTARIOS, PETICIONES_A_LA_VEZ, async (archivo) => {
    try {
      if (!definitivaNueva && (await copia.match(urlDe(archivo)))) {
        return;
      }
      await guardarUno(copia, archivo);
    } catch (error) {
      faltan.push(error);
    }
  });
  if (faltan.length) {
    console.warn(
      `Faro: la copia sin conexión se ha guardado sin ${faltan.length} de ${COMPLEMENTARIOS.length} archivos complementarios (tipografías, imágenes o la página del recorrido).`,
      faltan.map((error) => /** @type {ConMensaje} */ (error)?.message ?? error),
    );
  }
}

/**
 * @returns {Promise<string[]>}
 */
async function imprescindiblesDeEstaVersion() {
  const politica = HUELLAS_DE_PAGINAS.size ? await disponibilidadSecciones() : null;
  if (politica && (politica.fallo || !politica.documento)) {
    throw new Error('No se puede comprobar la disponibilidad de las secciones');
  }
  return IMPRESCINDIBLES.filter((archivo) => {
    const seccion = seccionDeLaClave(urlDe(archivo));
    return !HUELLAS_DE_PAGINAS.has(urlDe(archivo)) || !seccion || politica?.documento?.secciones[seccion] === true;
  });
}

/**
 * @param {() => void} [alRecibir]
 * @returns {Promise<boolean>}
 */
async function reponerLaEntradaDelRecorrido(alRecibir) {
  const clave = urlDe(ENTRADA_DEL_RECORRIDO);
  const huella = HUELLAS_DE_LA_COPIA.get(clave);
  if (!COMPLEMENTARIOS.includes(ENTRADA_DEL_RECORRIDO) || huella === undefined) {
    return true;
  }
  /** @type {Response | undefined} */
  let respuesta;
  try {
    const copia = await caches.open(COPIA);
    if ((await modoDeLaInstalacion(copia)) !== 'publica') {
      return true;
    }
    respuesta = await consultarLaEntrada(clave);
    if (await nadaQueGuardar(copia, huella, respuesta)) {
      return true;
    }
    const necesaria = await laNecesitaSuSeccion(clave);
    if (necesaria !== true || !respuesta) {
      return necesaria === false;
    }
    const motivo = noSirveComoCopia(clave, respuesta);
    if (motivo) {
      throw new Error(`${ENTRADA_DEL_RECORRIDO}: ${motivo}`);
    }
    await copia.put(clave, await deEstaVersion(ENTRADA_DEL_RECORRIDO, respuesta, alRecibir));
    anotarEscrituraEnLaCopia();
    await anotarElRecorrido('activo');
    return true;
  } catch (error) {
    console.warn('Faro: la copia sin conexión sigue sin la página del recorrido.', error);
    return false;
  } finally {
    if (respuesta && !respuesta.bodyUsed) {
      await respuesta.body?.cancel().catch(() => undefined);
    }
  }
}

/**
 * @param {Cache} copia
 * @param {string} huella
 * @param {Response | undefined} respuesta
 * @returns {Promise<boolean>}
 */
async function nadaQueGuardar(copia, huella, respuesta) {
  if (respuesta && (await siEstaProtegido(respuesta))) {
    return true;
  }
  if ((await estadoDelRecorrido()) === 'protegido') {
    return respuesta?.status !== HTTP_SECCIONES.correcto;
  }
  const guardada = await copia.match(urlDe(ENTRADA_DEL_RECORRIDO));
  return guardada !== undefined && (await cuadraLaEntradaGuardada(guardada, huella));
}

/**
 * @param {string} clave
 * @returns {Promise<boolean | undefined>}
 */
async function laNecesitaSuSeccion(clave) {
  const politica = await disponibilidadSecciones();
  if (politica.fallo || !politica.documento) {
    return undefined;
  }
  const seccion = seccionDeLaClave(clave);
  return !seccion || politica.documento.secciones[seccion] === true;
}

/**
 * @param {string} clave
 * @returns {Promise<Response | undefined>}
 */
async function consultarLaEntrada(clave) {
  try {
    return await fetch(clave, {
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(PLAZO_DE_LA_CONSULTA_MS),
    });
  } catch {
    return undefined;
  }
}

async function borrarCopiasViejas() {
  const nombres = await caches.keys();
  if (self.registration.installing || self.registration.waiting) {
    return;
  }
  const viejas = nombres.filter(
    (nombre) => nombre === COPIA_DEL_ESTADO || (nombre.startsWith(PREFIJO) && nombre !== COPIA),
  );
  await Promise.all(viejas.map((nombre) => caches.delete(nombre)));
}

async function activarVersion() {
  await borrarCopiasViejas();
  await self.clients.claim();
}

export {
  activarVersion,
  anotarEscrituraEnLaCopia,
  deEstaVersion,
  enTandas,
  escriturasEnLaCopia,
  guardarCopia,
  HuellaQueNoCoincide,
  imprescindiblesDeEstaVersion,
  marcadaPorElAcceso,
  modoDeLaCopia,
  noSirveComoCopia,
  PETICIONES_A_LA_VEZ,
  reponerLaEntradaDelRecorrido,
  respuestaParaLaCopia,
  siEstaProtegido,
};
