const PREPARAR_PAQUETE = 'PREPARAR_PAQUETE';
const ESTADO_DEL_PAQUETE = 'ESTADO_DEL_PAQUETE';
const PROGRESO_DEL_PAQUETE = 'PROGRESO_DEL_PAQUETE';
const PRIMER_ANALISIS_DEL_PAQUETE = 'PRIMER_ANALISIS_DEL_PAQUETE';

const PLAZO_SIN_AVANCE_MS = 30_000;
const LATIDO_DE_LA_PAGINA_MS = 20_000;
const PLAZO_DEL_SERVICE_WORKER_MS = 120_000;

export const MARCA_REGISTRO_FALLIDO = 'registroFallido';
export const EVENTO_REGISTRO_FALLIDO = 'faro-registro-fallido';

export function contarElRegistroFallido() {
  const raiz = document.documentElement;
  if (raiz.dataset[MARCA_REGISTRO_FALLIDO] !== undefined) {
    return;
  }
  raiz.dataset[MARCA_REGISTRO_FALLIDO] = '';
  window.dispatchEvent(new Event(EVENTO_REGISTRO_FALLIDO));
}

/**
 * @returns {{ fallido: Promise<void>, dejarDeEscuchar: () => void }}
 */
function registroFallido() {
  let dejarDeEscuchar = () => {};
  /** @type {Promise<void>} */
  const fallido = new Promise((resolver) => {
    if (globalThis.document?.documentElement.dataset[MARCA_REGISTRO_FALLIDO] !== undefined) {
      resolver();
      return;
    }
    const alFallar = () => resolver();
    globalThis.addEventListener?.(EVENTO_REGISTRO_FALLIDO, alFallar, { once: true });
    dejarDeEscuchar = () => globalThis.removeEventListener?.(EVENTO_REGISTRO_FALLIDO, alFallar);
  });
  return { fallido, dejarDeEscuchar };
}

export class SinServiceWorker extends Error {
  /** @override */
  name = 'SinServiceWorker';
}

export class ServiceWorkerNoDisponible extends SinServiceWorker {
  /** @override */
  name = 'ServiceWorkerNoDisponible';
}

export class PaqueteSinRespuesta extends TypeError {
  /** @override */
  name = 'PaqueteSinRespuesta';
}

/**
 * @template T
 * @param {Promise<T>} promesa
 * @param {number} ms
 * @param {string} motivo
 * @returns {Promise<T>}
 */
function conPlazo(promesa, ms, motivo) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let plazo;
  const vencido = new Promise((_, rechazar) => {
    plazo = setTimeout(() => rechazar(new PaqueteSinRespuesta(motivo)), ms);
  });
  return /** @type {Promise<T>} */ (Promise.race([promesa, vencido])).finally(() => clearTimeout(plazo));
}

/**
 * @param {unknown} datos
 * @returns {boolean}
 */
function esAvisoDeLaCopia(datos) {
  return (
    esEstado(datos) ||
    (esObjetoConTipo(datos) && (datos.type === PROGRESO_DEL_PAQUETE || datos.type === PRIMER_ANALISIS_DEL_PAQUETE))
  );
}

/**
 * @param {unknown} datos
 * @returns {string | null}
 */
function versionDelPrimerAnalisis(datos) {
  return esObjetoConTipo(datos) &&
    datos.type === PRIMER_ANALISIS_DEL_PAQUETE &&
    'version' in datos &&
    typeof datos.version === 'string'
    ? datos.version
    : null;
}

/**
 * @param {unknown} datos
 * @param {(version: string) => void} alPrimerAnalisis
 */
function contarElPrimerAnalisis(datos, alPrimerAnalisis) {
  const version = versionDelPrimerAnalisis(datos);
  if (version !== null) {
    alPrimerAnalisis(version);
  }
}

/** @param {unknown} datos @returns {datos is { type: unknown }} */
function esObjetoConTipo(datos) {
  return typeof datos === 'object' && datos !== null && 'type' in datos;
}

/**
 * @param {unknown} datos
 * @returns {datos is { type: string, version?: unknown, completo?: unknown, faltaElRecorrido?: unknown }}
 */
function esEstado(datos) {
  return esObjetoConTipo(datos) && datos.type === ESTADO_DEL_PAQUETE;
}

/**
 * @returns {Promise<void>}
 */
export async function pedirAlmacenPersistente() {
  if (!navigator.storage?.persist) {
    return;
  }
  try {
    if (!(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {}
}

/**
 * @typedef {{ addEventListener: (tipo: 'message', oyente: (evento: MessageEvent) => void) => void,
 *   removeEventListener: (tipo: 'message', oyente: (evento: MessageEvent) => void) => void }} Escucha
 */

/**
 * @param {Escucha} contenedor
 * @param {() => void} pedir
 * @param {{ esAviso: (datos: unknown) => boolean, esFinal: (datos: unknown) => boolean, sinPlazo?: boolean,
 *   alAvisar?: (datos: unknown) => void }} opciones
 * @returns {Promise<unknown>}
 */
export function seguirAlServiceWorker(contenedor, pedir, { esAviso, esFinal, sinPlazo = false, alAvisar = () => {} }) {
  return new Promise((resolver, rechazar) => {
    const terminar = () => {
      relojes.parar();
      contenedor.removeEventListener('message', alResponder);
    };
    const relojes = relojesDeLaCopia(pedir, sinPlazo, () => {
      terminar();
      rechazar(new PaqueteSinRespuesta('El service worker ha dejado de avisar'));
    });
    /** @param {MessageEvent} evento */
    const alResponder = (evento) => {
      /** @type {unknown} */
      const datos = evento.data;
      if (esFinal(datos)) {
        terminar();
        resolver(datos);
      } else if (esAviso(datos)) {
        relojes.alAvisar();
        alAvisar(datos);
      }
    };
    contenedor.addEventListener('message', alResponder);
    relojes.empezar();
    pedir();
  });
}

/**
 * @param {ServiceWorkerContainer} contenedor
 * @param {ServiceWorkerRegistration} registro
 * @param {{ type: string, revisar?: true }} mensaje
 * @param {{ sinPlazo?: boolean, alPrimerAnalisis?: (version: string) => void }} [opciones]
 * @returns {Promise<{ version: string, completo: boolean }>}
 */
async function seguirLaCopia(contenedor, registro, mensaje, { sinPlazo = false, alPrimerAnalisis = () => {} } = {}) {
  contenedor.startMessages();
  const datos = /** @type {{ version?: unknown, completo?: unknown }} */ (
    await seguirAlServiceWorker(contenedor, () => registro.active?.postMessage(mensaje), {
      esAviso: esAvisoDeLaCopia,
      esFinal: esEstado,
      sinPlazo,
      alAvisar: (aviso) => contarElPrimerAnalisis(aviso, alPrimerAnalisis),
    })
  );
  if (typeof datos.version !== 'string') {
    throw new TypeError('El service worker no dice qué versión guarda');
  }
  return { version: datos.version, completo: datos.completo === true };
}

/**
 * @param {() => void} pedir
 * @param {boolean} sinPlazo
 * @param {() => void} rendirse
 * @returns {{ empezar: () => void, alAvisar: () => void, parar: () => void }}
 */
function relojesDeLaCopia(pedir, sinPlazo, rendirse) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let plazo;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let latido;
  let haContestado = false;
  let pedidaOtraVez = false;
  const latir = () => {
    latido = setTimeout(() => {
      pedir();
      latir();
    }, LATIDO_DE_LA_PAGINA_MS);
  };
  const esperar = () => {
    clearTimeout(plazo);
    if (sinPlazo && !haContestado) {
      return;
    }
    plazo = setTimeout(() => {
      if (haContestado && !pedidaOtraVez) {
        pedidaOtraVez = true;
        pedir();
        esperar();
      } else {
        rendirse();
      }
    }, PLAZO_SIN_AVANCE_MS);
  };
  const alAvisar = () => {
    if (!haContestado) {
      haContestado = true;
      latir();
    }
    pedidaOtraVez = false;
    esperar();
  };
  const parar = () => {
    clearTimeout(plazo);
    clearTimeout(latido);
  };
  return { empezar: esperar, alAvisar, parar };
}

/**
 * @returns {Promise<void>}
 */
export async function prepararPaqueteSinConexion() {
  const contenedor = navigator.serviceWorker;
  const registro = await contenedor.ready;
  if (!registro?.active) {
    return;
  }
  seguirLaCopia(contenedor, registro, { type: PREPARAR_PAQUETE }, { sinPlazo: true }).catch(() => {});
}

/**
 * @param {{ revisar?: boolean, alPrimerAnalisis?: (version: string) => void }} [opciones]
 * @returns {Promise<{ version: string, completo: boolean }>}
 */
export async function estadoDelPaquete({ revisar = false, alPrimerAnalisis = () => {} } = {}) {
  const contenedor = navigator.serviceWorker;
  if (!contenedor) {
    throw new ServiceWorkerNoDisponible('El navegador no ofrece service workers');
  }
  const { fallido, dejarDeEscuchar } = registroFallido();
  const trasElFallo = fallido.then(async () => {
    if (!(await contenedor.getRegistration())) {
      throw new SinServiceWorker('No hay service worker que guarde el paquete');
    }
    return contenedor.ready;
  });
  const registro = await conPlazo(
    Promise.race([contenedor.ready, trasElFallo]),
    PLAZO_DEL_SERVICE_WORKER_MS,
    'No hay ningún service worker activo que guarde el paquete',
  )
    .catch(async (motivo) => {
      if (motivo instanceof SinServiceWorker) {
        throw motivo;
      }
      if (!(await contenedor.getRegistration())) {
        throw new SinServiceWorker('No hay service worker que guarde el paquete');
      }
      throw motivo;
    })
    .finally(dejarDeEscuchar);
  return seguirLaCopia(
    contenedor,
    registro,
    {
      type: PREPARAR_PAQUETE,
      ...(revisar ? { revisar: true } : {}),
      ...(contenedor.controller === null ? { recuperarControl: true } : {}),
    },
    { alPrimerAnalisis },
  );
}

/**
 * @typedef {{ archivos: number, guardados: number, bytes: number | null, bytesTotales: number | null, bytesRecibidos?: number }} AvanceDelPrimerAnalisis
 * @typedef {{ archivos: number | null, guardados: number | null, bytes: number | null, bytesTotales: number | null,
 *   exacto: boolean, completo: boolean, primerAnalisis: AvanceDelPrimerAnalisis | null }} AvanceDeLaCopia
 */

/** @param {unknown} bytes @param {unknown} total */
function sonBytes(bytes, total) {
  return (
    Number.isInteger(bytes) &&
    Number.isInteger(total) &&
    Number(total) > 0 &&
    Number(bytes) >= 0 &&
    Number(bytes) <= Number(total)
  );
}

/**
 * @param {unknown} datos
 * @returns {AvanceDeLaCopia | null}
 */
export function leerAvanceDeLaCopia(datos) {
  if (esEstado(datos)) {
    return typeof datos.version === 'string'
      ? {
          archivos: null,
          guardados: null,
          bytes: null,
          bytesTotales: null,
          exacto: false,
          completo: datos.completo === true && datos.faltaElRecorrido !== true,
          primerAnalisis: null,
        }
      : null;
  }
  if (typeof datos !== 'object' || datos === null || !('type' in datos) || datos.type !== PROGRESO_DEL_PAQUETE) {
    return null;
  }
  const { archivos, guardados, bytes, bytesTotales, exacto, primerAnalisis } = /**
   * @type {{ archivos?: unknown, guardados?: unknown, bytes?: unknown, bytesTotales?: unknown, exacto?: unknown,
   *   primerAnalisis?: unknown }}
   */ (datos);
  if (
    !Number.isInteger(archivos) ||
    !Number.isInteger(guardados) ||
    Number(archivos) <= 0 ||
    Number(guardados) < 0 ||
    Number(guardados) > Number(archivos)
  ) {
    return null;
  }
  const conBytes = sonBytes(bytes, bytesTotales);
  return {
    archivos: Number(archivos),
    guardados: Number(guardados),
    bytes: conBytes ? Number(bytes) : null,
    bytesTotales: conBytes ? Number(bytesTotales) : null,
    exacto: conBytes && exacto === true,
    completo: false,
    primerAnalisis: leerAvanceDelPrimerAnalisis(primerAnalisis),
  };
}

/**
 * @param {unknown} avance
 * @returns {AvanceDelPrimerAnalisis | null}
 */
function leerAvanceDelPrimerAnalisis(avance) {
  if (typeof avance !== 'object' || avance === null) {
    return null;
  }
  const { archivos, guardados, bytes, bytesTotales, bytesRecibidos } =
    /** @type {{ archivos?: unknown, guardados?: unknown, bytes?: unknown, bytesTotales?: unknown, bytesRecibidos?: unknown }} */ (
      avance
    );
  if (
    !Number.isInteger(archivos) ||
    !Number.isInteger(guardados) ||
    Number(archivos) <= 0 ||
    Number(guardados) < 0 ||
    Number(guardados) > Number(archivos)
  ) {
    return null;
  }
  const conBytes = sonBytes(bytes, bytesTotales);
  return {
    archivos: Number(archivos),
    guardados: Number(guardados),
    bytes: conBytes ? Number(bytes) : null,
    bytesTotales: conBytes ? Number(bytesTotales) : null,
    ...(conBytes && sonBytes(bytesRecibidos, bytesTotales) ? { bytesRecibidos: Number(bytesRecibidos) } : {}),
  };
}

/**
 * @param {(avance: AvanceDeLaCopia) => void} oyente
 * @returns {() => void}
 */
export function escucharLaCopia(oyente) {
  const contenedor = globalThis.navigator?.serviceWorker;
  if (!contenedor) {
    return () => {};
  }
  /** @param {MessageEvent} evento */
  const alRecibir = (evento) => {
    const avance = leerAvanceDeLaCopia(evento.data);
    if (avance) {
      oyente(avance);
    }
  };
  contenedor.addEventListener('message', alRecibir);
  contenedor.startMessages();
  return () => contenedor.removeEventListener('message', alRecibir);
}
