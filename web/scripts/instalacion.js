import { crearAviso } from './aviso.js';
import { urlDeGuion } from './confianza.js';
import { crear } from './dom.js';
import { escribir } from './idioma.js';
import { hayMensajeDeLaPersona } from './marcas-del-recorrido.js';
import {
  contarElRegistroFallido,
  pedirAlmacenPersistente,
  prepararPaqueteSinConexion,
} from './paquete-sin-conexion.js';
import { texto, traducible } from './textos.js';
import { MS_POR_DIA } from './tiempo.js';

/** @import { AvisoFlotante } from './aviso.js' */

const BASE = new URL('../', import.meta.url);
const ACTIVAR_VERSION_NUEVA = 'ACTIVATE_UPDATE';
const INSTALAR = traducible('instalacion.titulo');
const PAGINA_INSTALAR = new URL('instalar.html', BASE);
const MARCA_DE_LA_PAGINA_INSTALAR = '[data-instalar]';
const CAMBIO_DE_INSTALACION = 'cambio';
/**
 * @type {ReadonlySet<EstadoDeLaInstalacion>}
 */
const YA_INSTALADA = new Set(['abierta', 'instalada']);
const CANAL_DE_VERSIONES = 'faro-versiones';
const PREGUNTA = 'algo-que-perder?';
const RESPUESTA = 'algo-que-perder';
const ESPERA_RESPUESTAS_MS = 300;
const INSTALACION_QUE_NO_COINCIDE = 'INSTALACION_QUE_NO_COINCIDE';
const COPIA_DEL_ESTADO = `faro-estado:${BASE.href}`;
const ESTADO_DE_LA_INSTALACION = new URL('service-worker/instalacion.json', BASE).href;
const MARCA_NO_COINCIDE = 'instalacionNoCoincide';
const EVENTO_NO_COINCIDE = 'faro-instalacion-no-coincide';
const ACTUALIZACION_PERIODICA = 'faro-actualizar';
const INTERVALO_MINIMO_MS = MS_POR_DIA;
const PASO_SIN_RECORRIDO = '1';
/**
 * @typedef {Event & { prompt(): Promise<void>, userChoice: Promise<{ outcome: string }> }} PeticionDeInstalacion
 */
/**
 * @typedef {Object} Versiones
 * @property {BroadcastChannel | null} canal
 * @property {ServiceWorker | null} enEspera
 * @property {boolean} confirmada
 * @property {AvisoFlotante} aviso
 */

/**
 * @typedef {'abierta' | 'instalada' | 'disponible' | 'no-disponible'} EstadoDeLaInstalacion
 */
/**
 * @typedef {'aceptada' | 'rechazada' | 'no-disponible'} RespuestaDeInstalacion
 */

const modoAplicacion = matchMedia('(display-mode: standalone)');
const avisosDeInstalacion = new EventTarget();
/**
 * @type {PeticionDeInstalacion | null}
 */
let peticionInstalar = null;
let instaladaDesdeAqui = false;

/**
 * @returns {boolean}
 */
function abiertaComoAplicacion() {
  return modoAplicacion.matches || ('standalone' in navigator && navigator.standalone === true);
}

/** @returns {EstadoDeLaInstalacion} */
export function estadoDeLaInstalacion() {
  if (abiertaComoAplicacion()) {
    return 'abierta';
  }
  if (instaladaDesdeAqui) {
    return 'instalada';
  }
  return peticionInstalar ? 'disponible' : 'no-disponible';
}

/**
 * @param {(estado: EstadoDeLaInstalacion) => void} funcion
 * @returns {void}
 */
export function alCambiarLaInstalacion(funcion) {
  avisosDeInstalacion.addEventListener(CAMBIO_DE_INSTALACION, () => funcion(estadoDeLaInstalacion()));
}

function avisarDeLaInstalacion() {
  avisosDeInstalacion.dispatchEvent(new Event(CAMBIO_DE_INSTALACION));
}

/**
 * @returns {Promise<RespuestaDeInstalacion>}
 */
export async function instalar() {
  void pedirAlmacenPersistente();
  if (!peticionInstalar) {
    return 'no-disponible';
  }
  const peticion = peticionInstalar;
  peticionInstalar = null;
  try {
    await peticion.prompt();
    const aceptada = (await peticion.userChoice).outcome === 'accepted';
    instaladaDesdeAqui ||= aceptada;
    return aceptada ? 'aceptada' : 'rechazada';
  } catch (error) {
    if (error instanceof DOMException) {
      return 'no-disponible';
    }
    throw error;
  } finally {
    avisarDeLaInstalacion();
  }
}

window.addEventListener('beforeinstallprompt', (evento) => {
  evento.preventDefault();
  // @ts-expect-error El evento beforeinstallprompt es una PeticionDeInstalacion (ver su tipo, arriba).
  peticionInstalar = evento;
  avisarDeLaInstalacion();
});
window.addEventListener('appinstalled', () => {
  peticionInstalar = null;
  instaladaDesdeAqui = true;
  avisarDeLaInstalacion();
});
modoAplicacion.addEventListener('change', avisarDeLaInstalacion);

function prepararEnlaceDelMenu() {
  const menu = document.getElementById('menu');
  if (!menu || document.querySelector(MARCA_DE_LA_PAGINA_INSTALAR)) {
    return;
  }
  const enlace = escribir(crear('a', { href: PAGINA_INSTALAR.href, className: 'instalacion-enlace' }), INSTALAR);
  /** @param {EstadoDeLaInstalacion} estado */
  const mostrarSegun = (estado) => {
    enlace.hidden = YA_INSTALADA.has(estado);
  };
  mostrarSegun(estadoDeLaInstalacion());
  alCambiarLaInstalacion(mostrarSegun);
  menu.append(enlace);
}

/**
 * @returns {Promise<boolean>}
 */
async function permisoDeActualizacionPeriodica() {
  if (!navigator.permissions) {
    return false;
  }
  try {
    // @ts-expect-error El nombre es el de la especificación (WICG, Periodic Background Sync) y no está en PermissionName.
    const permiso = await navigator.permissions.query({ name: 'periodic-background-sync' });
    return permiso.state === 'granted';
  } catch {
    return false;
  }
}

/**
 * @param {ServiceWorkerRegistration} registro
 * @returns {Promise<void>}
 */
async function registrarActualizacionPeriodica(registro) {
  const sincronizacion = 'periodicSync' in registro ? registro.periodicSync : null;
  if (typeof sincronizacion !== 'object' || sincronizacion === null || !('register' in sincronizacion)) {
    return;
  }
  if (typeof sincronizacion.register !== 'function') {
    return;
  }
  try {
    await sincronizacion.register(ACTUALIZACION_PERIODICA, { minInterval: INTERVALO_MINIMO_MS });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      return;
    }
    console.warn('Faro no ha podido pedir la actualización en segundo plano; se actualizará al abrirlo.', error);
  }
}

/**
 * @param {ServiceWorkerRegistration} registro
 * @returns {Promise<void>}
 */
async function pedirActualizacionPeriodica(registro) {
  if (!('periodicSync' in registro) || !abiertaComoAplicacion()) {
    return;
  }
  if (!(await permisoDeActualizacionPeriodica())) {
    return;
  }
  await registrarActualizacionPeriodica(await navigator.serviceWorker.ready);
}

/**
 * @returns {boolean}
 */
function hayAlgoQuePerder() {
  const paso = document.body.dataset.paso;
  if (paso === undefined) {
    return false;
  }
  if (paso !== PASO_SIN_RECORRIDO) {
    return true;
  }
  const mensaje = document.getElementById('mensaje');
  const escrito = mensaje instanceof HTMLTextAreaElement ? mensaje.value.trim() : '';
  return Boolean(escrito) || hayMensajeDeLaPersona();
}

/**
 * @returns {BroadcastChannel | null}
 */
function abrirCanal() {
  if (!('BroadcastChannel' in window)) {
    return null;
  }
  const canal = new BroadcastChannel(CANAL_DE_VERSIONES);
  canal.addEventListener('message', ({ data }) => {
    if (data === PREGUNTA && hayAlgoQuePerder()) {
      canal.postMessage(RESPUESTA);
    }
  });
  return canal;
}

/**
 * @param {BroadcastChannel | null} canal
 * @returns {Promise<boolean>}
 */
function otraPestanaTieneAlgoQuePerder(canal) {
  if (!canal) {
    return Promise.resolve(false);
  }
  return new Promise((resolver) => {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let reloj;
    /** @param {boolean} respuesta */
    const terminar = (respuesta) => {
      canal.removeEventListener('message', alContestar);
      clearTimeout(reloj);
      resolver(respuesta);
    };
    /** @param {MessageEvent} mensaje */
    const alContestar = ({ data }) => {
      if (data === RESPUESTA) {
        terminar(true);
      }
    };
    canal.addEventListener('message', alContestar);
    reloj = setTimeout(() => terminar(false), ESPERA_RESPUESTAS_MS);
    canal.postMessage(PREGUNTA);
  });
}

function recargar() {
  document.documentElement.dataset.actualizando = '';
  location.reload();
}

/**
 * @param {() => void} alActualizar
 * @returns {AvisoFlotante}
 */
function crearAvisoVersion(alActualizar) {
  const aviso = crearAviso({
    nombre: traducible('instalacion.version-nombre'),
    botones: [
      { texto: traducible('instalacion.actualizar'), alPulsar: alActualizar },
      {
        texto: traducible('instalacion.mas-tarde'),
        nombre: traducible('instalacion.mas-tarde-nombre'),
        secundario: true,
        alPulsar: () => aviso.ocultar(),
      },
    ],
  });
  return aviso;
}

/** @param {Versiones} versiones */
function avisarDeVersion(versiones) {
  return versiones.aviso.mostrar(traducible('instalacion.version-nueva'), traducible('instalacion.version-anuncio'));
}

/**
 * @param {Versiones} versiones
 */
function pedirActivacion(versiones) {
  return versiones.enEspera?.postMessage({ type: ACTIVAR_VERSION_NUEVA });
}

/**
 * @param {Versiones} versiones
 */
async function actualizar(versiones) {
  if (!confirm(texto('instalacion.confirmar'))) {
    return;
  }
  if (versiones.enEspera?.state !== 'installed') {
    recargar();
    return;
  }
  if (await otraPestanaTieneAlgoQuePerder(versiones.canal)) {
    versiones.aviso.mostrar(traducible('instalacion.otra-pestana'));
    return;
  }
  versiones.confirmada = true;
  pedirActivacion(versiones);
}

/**
 * @param {Versiones} versiones
 */
function seguirAlControl(versiones) {
  let controlada = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!controlada) {
      controlada = true;
      return;
    }
    if (versiones.confirmada || !hayAlgoQuePerder()) {
      recargar();
    } else {
      avisarDeVersion(versiones);
    }
  });
}

/**
 * @param {Versiones} versiones
 * @param {ServiceWorker | null} trabajador
 */
async function atenderEnEspera(versiones, trabajador) {
  if (!trabajador || !navigator.serviceWorker.controller) {
    return;
  }
  versiones.enEspera = trabajador;
  if (hayAlgoQuePerder()) {
    avisarDeVersion(versiones);
    return;
  }
  if (!(await otraPestanaTieneAlgoQuePerder(versiones.canal))) {
    pedirActivacion(versiones);
  }
}

/**
 * @returns {(trabajador: ServiceWorker | null) => Promise<void>}
 */
function vigilarVersiones() {
  /** @type {Versiones} */
  const versiones = {
    canal: abrirCanal(),
    enEspera: null,
    confirmada: false,
    aviso: crearAvisoVersion(() => {
      void actualizar(versiones);
    }),
  };
  seguirAlControl(versiones);
  return (trabajador) => atenderEnEspera(versiones, trabajador);
}

/**
 * @returns {Promise<ServiceWorkerRegistration | null>}
 */
async function pedirRegistro() {
  /** @type {unknown} */
  let registro = null;
  try {
    registro = await navigator.serviceWorker.register(urlDeGuion(new URL('service-worker.js', BASE)), {
      scope: BASE.pathname,
      updateViaCache: 'none',
    });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'SecurityError')) {
      console.warn('No se pudo preparar Faro para usar sin conexión.', error);
      contarElRegistroFallido();
      return null;
    }
  }
  if (registro instanceof ServiceWorkerRegistration) {
    return registro;
  }
  console.info('Este navegador no deja guardar Faro para usarlo sin conexión: funciona con conexión.');
  contarElRegistroFallido();
  return null;
}

function contarQueNoCoincide() {
  const raiz = document.documentElement;
  if (raiz.dataset[MARCA_NO_COINCIDE] !== undefined) {
    return;
  }
  raiz.dataset[MARCA_NO_COINCIDE] = '';
  window.dispatchEvent(new Event(EVENTO_NO_COINCIDE));
}

/**
 * @param {number} desde
 * @returns {Promise<boolean>}
 */
async function constanciaDeQueNoCoincide(desde) {
  try {
    const guardada = await caches.match(ESTADO_DE_LA_INSTALACION, { cacheName: COPIA_DEL_ESTADO });
    /** @type {unknown} */
    const estado = guardada ? await guardada.json() : null;
    return (
      typeof estado === 'object' &&
      estado !== null &&
      'motivo' in estado &&
      estado.motivo === 'no-coincide' &&
      'cuando' in estado &&
      typeof estado.cuando === 'number' &&
      estado.cuando >= desde
    );
  } catch {
    return false;
  }
}

/**
 * @param {ServiceWorkerRegistration} registro
 * @param {boolean | number} sabido
 */
async function siNoCoincide(registro, sabido) {
  if (!registro.active && (sabido === true || (await constanciaDeQueNoCoincide(Number(sabido))))) {
    console.warn(
      'Faro no ha podido guardar su copia para usar sin conexión: uno de sus archivos no es el de esta versión.',
    );
    contarQueNoCoincide();
  }
}

/**
 * @param {ServiceWorkerRegistration} registro
 * @param {ServiceWorker} trabajador
 * @param {() => void} alInstalarse
 */
function seguirLaInstalacion(registro, trabajador, alInstalarse) {
  let instalado = false;
  const desde = Date.now();
  trabajador.addEventListener('statechange', () => {
    if (trabajador.state === 'installed') {
      instalado = true;
      alInstalarse();
    }
    if (trabajador.state === 'redundant' && !instalado) {
      console.warn('Faro no ha podido guardar su copia para usar sin conexión. Volverá a intentarlo.');
      void siNoCoincide(registro, desde);
    }
  });
}

/**
 * @param {(trabajador: ServiceWorker | null) => Promise<void>} avisar
 */
async function registrarServiceWorker(avisar) {
  const registro = await pedirRegistro();
  if (!registro) {
    return;
  }
  void avisar(registro.waiting);
  void pedirActualizacionPeriodica(registro);
  void prepararPaqueteSinConexion();
  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    if (
      typeof data === 'object' &&
      data !== null &&
      data.type === INSTALACION_QUE_NO_COINCIDE &&
      data.base === BASE.href
    ) {
      void siNoCoincide(registro, true);
    }
  });
  /** @type {WeakSet<ServiceWorker>} */
  const seguidos = new WeakSet();
  const seguir = () => {
    const trabajador = registro.installing;
    if (trabajador && !seguidos.has(trabajador)) {
      seguidos.add(trabajador);
      seguirLaInstalacion(registro, trabajador, () => void avisar(trabajador));
    }
  };
  seguir();
  registro.addEventListener('updatefound', seguir);
}

/**
 * @returns {void}
 */
export function iniciarInstalacion() {
  prepararEnlaceDelMenu();
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    return;
  }
  const avisar = vigilarVersiones();
  /** @returns {void} */
  const registrar = () => void registrarServiceWorker(avisar);
  if (document.readyState === 'complete') {
    registrar();
  } else {
    window.addEventListener('load', registrar, { once: true });
  }
}
