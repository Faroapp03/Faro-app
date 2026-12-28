import { BASE, urlDe } from './catalogo.js';
import { anotarEscrituraEnLaCopia, respuestaParaLaCopia } from './copia.js';

const almacenDelModo = () => caches.open(`faro-modo:${BASE.href}`);
const claveDelModo = () => urlDe('modo-de-la-instalacion');
const claveDelRecorrido = () => urlDe('estado-del-recorrido');
const turnoDeLasMarcas = () => `faro-modo:${BASE.href}`;
const inicio = () => urlDe('inicio.html');
const NO_AUTENTICADO = 401;
const PROHIBIDO = 403;
const ESTADOS_SIN_SESION = [NO_AUTENTICADO, PROHIBIDO];
const CORRECTO = 200;
const PRIMERA_REDIRECCION = 300;
const PLAZO_DE_LA_SONDA_MS = 1000;
const PLAZO_DE_LA_CONSULTA_MS = 10_000;

/**
 * @typedef {'publica' | 'privada'} Modo
 * @typedef {'activo' | 'protegido'} EstadoDelRecorrido
 */

/**
 * @param {Response} respuesta
 * @returns {Modo | undefined}
 */
function evidenciaDe(respuesta) {
  const portal = respuesta.headers.get('x-faro-portal');
  if (respuesta.status === CORRECTO && portal === 'publico') {
    return 'publica';
  }
  const exito = respuesta.status >= CORRECTO && respuesta.status < PRIMERA_REDIRECCION;
  const rechazo = ESTADOS_SIN_SESION.includes(respuesta.status);
  if (respuesta.type === 'opaqueredirect' || ((exito || rechazo) && portal === 'privado')) {
    return 'privada';
  }
  return undefined;
}

/** @param {string} clave @returns {Promise<string | undefined>} */
async function leerMarca(clave) {
  return (await (await almacenDelModo()).match(clave))?.text();
}

/**
 * @param {string} clave
 * @param {string} valor
 * @returns {Promise<boolean>}
 */
async function cambiarMarca(clave, valor) {
  try {
    return await navigator.locks.request(turnoDeLasMarcas(), async () => {
      if ((await leerMarca(clave)) === valor) {
        return false;
      }
      await (await almacenDelModo()).put(clave, new Response(valor));
      return true;
    });
  } catch (error) {
    console.warn('Faro: no se ha podido anotar el modo de la instalación o del recorrido.', error);
    return false;
  }
}

/** @returns {Promise<Modo | undefined>} */
async function marcaDelModo() {
  const texto = await leerMarca(claveDelModo());
  return texto === 'publica' || texto === 'privada' ? texto : undefined;
}

/**
 * @param {Cache} copia
 * @returns {Promise<Modo>}
 */
async function modoDeLaInstalacion(copia) {
  const marca = await marcaDelModo();
  if (marca) {
    return marca;
  }
  const guardada = await copia.match(inicio());
  return guardada?.headers.get('x-faro-portal') === 'publico' ? 'publica' : 'privada';
}

/**
 * @param {Modo} modo
 * @returns {Promise<boolean>}
 */
async function fijarModo(modo) {
  return (await cambiarMarca(claveDelModo(), modo)) && modo === 'privada';
}

/**
 * @returns {Promise<EstadoDelRecorrido | undefined>}
 */
async function estadoDelRecorrido() {
  const texto = await leerMarca(claveDelRecorrido()).catch(() => 'protegido');
  return texto === 'activo' || texto === 'protegido' ? texto : undefined;
}

/** @param {EstadoDelRecorrido} estado */
async function anotarElRecorrido(estado) {
  await cambiarMarca(claveDelRecorrido(), estado);
}

const PAUSA_DE_LA_ESPERA_MS = 100;
const ESPERAS_DE_LA_PESTANA = 10;

/**
 * @param {FetchEvent} evento
 * @param {boolean} enPlazo
 */
async function llevarAlPortal(evento, enPlazo) {
  const nueva = evento.resultingClientId;
  for (let espera = 0; nueva && espera < ESPERAS_DE_LA_PESTANA && !(await self.clients.get(nueva)); espera++) {
    await new Promise((resolver) => setTimeout(resolver, PAUSA_DE_LA_ESPERA_MS));
  }
  const pestanas = await self.clients.matchAll({ type: 'window' });
  const navegando = enPlazo ? [nueva, evento.clientId] : [];
  await Promise.all(
    pestanas
      .filter((pestana) => !navegando.includes(pestana.id) && pestana.url.startsWith(BASE.href))
      .map((pestana) => /** @type {WindowClient} */ (pestana).navigate(pestana.url).catch(() => undefined)),
  );
}

/**
 * @param {Response} respuesta
 */
async function anotarModoAlInstalar(respuesta) {
  if (evidenciaDe(respuesta) === 'publica') {
    await fijarModo('publica');
  }
}

/**
 * @param {Cache} copia
 * @returns {Promise<{evidencia: Modo | undefined, aPrivada: boolean}>}
 */
async function sondearInicio(copia) {
  try {
    const respuesta = await fetch(inicio(), {
      redirect: 'manual',
      cache: 'no-store',
      credentials: 'include',
      signal: AbortSignal.timeout(PLAZO_DE_LA_CONSULTA_MS),
    });
    await respuesta.body?.cancel().catch(() => undefined);
    const evidencia = evidenciaDe(respuesta);
    const aPrivada = evidencia ? await fijarModo(evidencia) : false;
    if (evidencia === 'publica' && !(await copia.match(inicio()))) {
      await reponerInicio(copia);
    }
    return { evidencia, aPrivada };
  } catch {
    return { evidencia: undefined, aPrivada: false };
  }
}

/** @param {Cache} copia */
async function reponerInicio(copia) {
  try {
    await copia.put(inicio(), await respuestaParaLaCopia('inicio.html'));
    anotarEscrituraEnLaCopia();
  } catch (error) {
    console.warn('Faro: inicio.html no ha vuelto a la copia sin conexión.', error);
  }
}

/**
 * @param {FetchEvent} evento
 * @param {Cache} copia
 * @returns {Promise<boolean>}
 */
async function pasaAPrivada(evento, copia) {
  const sonda = sondearInicio(copia);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let plazo;
  const vencido = new Promise((resolver) => {
    plazo = setTimeout(resolver, PLAZO_DE_LA_SONDA_MS, undefined);
  });
  const enPlazo = await Promise.race([sonda, vencido]);
  clearTimeout(plazo);
  evento.waitUntil(
    sonda.then(({ aPrivada }) => (aPrivada ? llevarAlPortal(evento, enPlazo !== undefined) : undefined)),
  );
  return enPlazo?.evidencia === 'privada';
}

/**
 * @param {FetchEvent} evento
 * @param {Cache} copia
 * @param {Response} respuesta
 */
function revisarSiVuelveAPublica(evento, copia, respuesta) {
  if (evidenciaDe(respuesta) !== 'privada') {
    evento.waitUntil(sondearInicio(copia));
  }
}

export {
  anotarElRecorrido,
  anotarModoAlInstalar,
  ESTADOS_SIN_SESION,
  estadoDelRecorrido,
  modoDeLaInstalacion,
  PLAZO_DE_LA_CONSULTA_MS,
  pasaAPrivada,
  revisarSiVuelveAPublica,
};
