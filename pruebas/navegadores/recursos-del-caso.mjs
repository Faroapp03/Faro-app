import { detenerArbol, listarConPs } from '../../scripts/detener-arbol.ts';

/** @typedef {import('../../scripts/detener-arbol.ts').Proceso} Proceso */
/** @typedef {import('../../scripts/detener-arbol.ts').TablaDeProcesos} TablaDeProcesos */

export const PLAZO_DE_ARRANQUE_MS = 90_000;
export const MARGEN_DE_RESPALDO_MS = 5_000;
export const PLAZO_DE_CIERRE_MS = 20_000;
const PLAZO_DEL_AFTER_MS = 90_000;

/**
 * @template T
 * @param {Promise<T>} promesa
 * @param {number} ms
 * @param {string} paso
 * @returns {Promise<T>}
 */
export async function conPlazo(promesa, ms, paso) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let temporizador;
  const vencida = new Promise((_resolver, rechazar) => {
    temporizador = setTimeout(() => rechazar(new Error(`${paso} (plazo de ${ms} ms)`)), ms);
  });
  try {
    return await Promise.race([promesa, vencida]);
  } finally {
    clearTimeout(temporizador);
  }
}

const CON_PLAZO_PROPIO = new WeakSet();

/**
 * @typedef {{ nombre: string, recurso: unknown, cerrar: () => unknown, forzar: (() => unknown) | undefined,
 *   cierre: Promise<void> | undefined }} Entrada
 */

/**
 * @param {Entrada} entrada
 * @param {number} plazoMs
 */
async function cerrarConPlazo(entrada, plazoMs) {
  try {
    await conPlazo(Promise.resolve().then(entrada.cerrar), plazoMs, `${entrada.nombre} no se cerró`);
  } catch (error) {
    if (!entrada.forzar) {
      throw error;
    }
    try {
      await entrada.forzar();
    } catch (fallo) {
      throw new AggregateError(
        [error, fallo],
        `${errorComoTexto(error)}; tampoco se pudo forzar: ${errorComoTexto(fallo)}`,
      );
    }
    throw new Error(`${errorComoTexto(error)}; se ha forzado su cierre`, { cause: error });
  }
}

/**
 * @param {readonly Entrada[]} abiertos
 * @param {(entrada: Entrada) => Promise<void>} cerrarEntrada
 */
async function cerrarTodas(abiertos, cerrarEntrada) {
  const fallos = [];
  for (const entrada of [...abiertos].reverse()) {
    try {
      await cerrarEntrada(entrada);
    } catch (error) {
      fallos.push(error);
    }
  }
  if (fallos.length) {
    throw new AggregateError(fallos, `La limpieza del caso no se completó: ${fallos.map(errorComoTexto).join('; ')}`);
  }
}

/**
 * @param {import('node:test').TestContext} t
 * @param {ReadonlySet<{ paso: string }>} enCurso
 */
function decirLoQueSeguiaEnCurso(t, enCurso) {
  if (t.signal.aborted && enCurso.size) {
    const pasos = [...enCurso].map(({ paso }) => paso).join('; ');
    console.error(`el caso «${t.name}» venció o se canceló durante: ${pasos}`);
  }
}

/**
 * @param {import('node:test').TestContext} t
 * @param {{ limpiado: boolean, enCurso: ReadonlySet<{ paso: string }>, vigilancias: ReadonlySet<Vigilancia> }} estado
 * @param {() => Promise<void>} cerrarLoQueQuede
 */
function limpiarAlTerminar(t, estado, cerrarLoQueQuede) {
  t.after(
    () => {
      estado.limpiado = true;
      for (const vigilancia of estado.vigilancias) {
        vigilancia.fijar();
      }
      decirLoQueSeguiaEnCurso(t, estado.enCurso);
      return cerrarLoQueQuede();
    },
    { timeout: PLAZO_DEL_AFTER_MS },
  );
}

/**
 * @param {import('node:test').TestContext} t
 * @param {{ plazoDeCierreMs?: number }} [opciones]
 */
export function recursosDelCaso(t, { plazoDeCierreMs = PLAZO_DE_CIERRE_MS } = {}) {
  /** @type {Entrada[]} */
  const abiertos = [];
  /** @type {{ limpiado: boolean, enCurso: Set<{ paso: string }>, vigilancias: Set<Vigilancia> }} */
  const estado = { limpiado: false, enCurso: new Set(), vigilancias: new Set() };

  /** @param {Entrada} entrada */
  const cerrarEntrada = (entrada) => {
    entrada.cierre ??= cerrarConPlazo(entrada, plazoDeCierreMs);
    return entrada.cierre;
  };

  limpiarAlTerminar(t, estado, () => cerrarTodas(abiertos, cerrarEntrada));

  const recursos = {
    /**
     * @template R
     * @param {string} nombre
     * @param {() => R | Promise<R>} crear
     * @param {(recurso: R) => unknown} cerrar
     * @param {{ forzar?: (recurso: R) => unknown }} [opciones]
     * @returns {Promise<R>}
     */
    async abrir(nombre, crear, cerrar, { forzar } = {}) {
      rechazarSiTermino(estado, `${nombre} no se abrió`);
      const recurso = await crear();
      /** @type {Entrada} */
      const entrada = {
        nombre,
        recurso,
        cerrar: () => cerrar(recurso),
        forzar: forzar && (() => forzar(recurso)),
        cierre: undefined,
      };
      abiertos.push(entrada);
      if (estado.limpiado) {
        await cerrarLaQueLlegoTarde(entrada, cerrarEntrada);
      }
      return recurso;
    },
    /**
     * @param {unknown} recurso
     * @returns {Promise<void>}
     */
    cerrar(recurso) {
      const entrada = abiertos.find((abierto) => abierto.recurso === recurso);
      const cierre = entrada
        ? cerrarEntrada(entrada)
        : Promise.reject(new Error('El recurso no se abrió con recursosDelCaso'));
      CON_PLAZO_PROPIO.add(cierre);
      return cierre;
    },
    /**
     * @template R
     * @param {string} paso
     * @param {() => Promise<R>} hacer
     * @returns {Promise<R>}
     */
    async durante(paso, hacer) {
      rechazarSiTermino(estado, `no se empezó: ${paso}`);
      const marca = { paso };
      estado.enCurso.add(marca);
      try {
        return await hacer();
      } finally {
        estado.enCurso.delete(marca);
      }
    },
  };
  ESTADOS_DEL_CASO.set(recursos, estado);
  return recursos;
}

/**
 * @param {{ limpiado: boolean }} estado
 * @param {string} que
 */
function rechazarSiTermino(estado, que) {
  if (estado.limpiado) {
    const motivo = `${que}: el caso ya había terminado`;
    avisarDelCierre(motivo);
    throw new Error(motivo);
  }
}

/**
 * @param {Entrada} entrada
 * @param {(entrada: Entrada) => Promise<void>} cerrarEntrada
 * @returns {Promise<never>}
 */
async function cerrarLaQueLlegoTarde(entrada, cerrarEntrada) {
  await cerrarEntrada(entrada).catch((error) => {
    avisarDelCierre(`${entrada.nombre} llegó cuando el caso ya había terminado: ${errorComoTexto(error)}`);
    throw error;
  });
  const motivo = `${entrada.nombre} llegó cuando el caso ya había terminado; se ha cerrado`;
  avisarDelCierre(motivo);
  throw new Error(motivo);
}

/** @param {unknown} error */
function errorComoTexto(error) {
  return error instanceof Error ? error.message : String(error);
}

/** @param {TablaDeProcesos} tabla */
const hijosEn = (tabla) => [...tabla.values()].filter((proceso) => proceso.ppid === process.pid && !proceso.terminado);

/** @param {Proceso} proceso */
const identidad = (proceso) => `${proceso.pid} ${proceso.inicio}`;

/** @typedef {{ fijar: () => void, nuevos: () => Proceso[], dejar: () => void }} Vigilancia */

/**
 * @type {WeakMap<object, { limpiado: boolean, vigilancias: Set<Vigilancia> }>}
 */
const ESTADOS_DEL_CASO = new WeakMap();

/**
 * @param {ReturnType<typeof recursosDelCaso> | undefined} [recursos]
 * @returns {Vigilancia}
 */
function vigilarHijos(recursos) {
  const estadoDelCaso = recursos && ESTADOS_DEL_CASO.get(recursos);
  /** @type {{ procesos: Proceso[] } | { error: unknown } | undefined} */
  let fijada = estadoDelCaso?.limpiado ? { procesos: [] } : undefined;
  const antes = new Set(fijada ? [] : hijosEn(listarConPs()).map(identidad));
  const leer = () => hijosEn(listarConPs()).filter((proceso) => !antes.has(identidad(proceso)));
  const delCaso = estadoDelCaso?.vigilancias;
  /** @type {Vigilancia} */
  const vigilancia = {
    fijar() {
      try {
        fijada ??= { procesos: leer() };
      } catch (error) {
        fijada = { error };
      }
    },
    nuevos() {
      if (!fijada) {
        return leer();
      }
      if ('error' in fijada) {
        throw new Error(`ps no respondió al terminar el caso: ${errorComoTexto(fijada.error)}`, {
          cause: fijada.error,
        });
      }
      return fijada.procesos;
    },
    dejar() {
      delCaso?.delete(vigilancia);
    },
  };
  delCaso?.add(vigilancia);
  return vigilancia;
}

/**
 * @template {{ close: () => unknown }} R
 * @param {() => R | Promise<R>} crear
 * @param {ReturnType<typeof recursosDelCaso> | undefined} [recursos]
 * @returns {Promise<{ recurso: R, procesos: Proceso[] }>}
 */
export async function conSusProcesos(crear, recursos) {
  const vigilancia = vigilarHijos(recursos);
  let recurso;
  try {
    recurso = await crear();
  } finally {
    vigilancia.dejar();
  }
  let procesos;
  try {
    procesos = vigilancia.nuevos();
  } catch (error) {
    try {
      await conPlazo(
        Promise.resolve().then(() => recurso.close()),
        PLAZO_DE_CIERRE_MS,
        'lo creado no se cerró',
      );
    } catch (fallo) {
      throw new AggregateError(
        [error, fallo],
        `no se pudieron ver los procesos de lo creado: ${errorComoTexto(error)}; tampoco se pudo cerrar: ${errorComoTexto(fallo)}`,
      );
    }
    throw new Error(`no se pudieron ver los procesos de lo creado, así que se ha cerrado: ${errorComoTexto(error)}`, {
      cause: error,
    });
  }
  return { recurso, procesos };
}

const ESPERA_TRAS_SENAL_MS = 1000;
const PAUSA_DE_COMPROBACION_MS = 25;

/** @param {Proceso} visto */
function sigueSiendo(visto) {
  let tabla;
  try {
    tabla = listarConPs();
  } catch (error) {
    throw new Error(`no se pudo comprobar si el proceso ${visto.pid} sigue siendo el mismo: ${errorComoTexto(error)}`, {
      cause: error,
    });
  }
  const actual = tabla.get(visto.pid);
  return Boolean(actual && !actual.terminado && actual.inicio === visto.inicio);
}

/**
 * @param {Proceso} visto
 * @returns {Promise<string[]>}
 */
async function terminarPorPid(visto) {
  for (const senal of /** @type {const} */ (['SIGTERM', 'SIGKILL'])) {
    if (!sigueSiendo(visto)) {
      return [];
    }
    try {
      process.kill(visto.pid, senal);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ESRCH') {
        return [`no se puede enviar ${senal} al proceso ${visto.pid} (${errorComoTexto(error)})`];
      }
    }
    const limite = Date.now() + ESPERA_TRAS_SENAL_MS;
    while (sigueSiendo(visto) && Date.now() < limite) {
      await new Promise((resolver) => setTimeout(resolver, PAUSA_DE_COMPROBACION_MS));
    }
  }
  return sigueSiendo(visto) ? [`sigue vivo el proceso ${visto.pid} tras SIGTERM y SIGKILL`] : [];
}

/**
 * @param {readonly Proceso[]} procesos
 */
export async function forzarProcesos(procesos) {
  const problemas = [];
  for (const visto of procesos) {
    if (visto.pgid === visto.pid) {
      problemas.push(...(await detenerArbol(visto.pid, { raizTerminada: () => !sigueSiendo(visto) })));
    } else {
      problemas.push(...(await terminarPorPid(visto)));
    }
  }
  if (problemas.length) {
    throw new Error(`no se pudieron terminar sus procesos: ${problemas.join('; ')}`);
  }
}

/**
 * @param {readonly Proceso[]} procesos
 */
export async function forzarLosVistos(procesos) {
  if (!procesos.length) {
    throw new Error('no se vieron procesos que forzar');
  }
  await forzarProcesos(procesos);
}

/**
 * @template {{ close: () => Promise<void> }} N
 * @param {ReturnType<typeof recursosDelCaso>} recursos
 * @param {string} nombre
 * @param {() => Promise<N>} crear
 * @returns {Promise<N>}
 */
export function abrirNavegador(recursos, nombre, crear) {
  /** @type {Proceso[]} */
  let procesos = [];
  return recursos.abrir(
    nombre,
    async () => {
      const creado = await conSusProcesos(crear, recursos);
      procesos = creado.procesos;
      return creado.recurso;
    },
    (navegador) => navegador.close(),
    { forzar: () => forzarLosVistos(procesos) },
  );
}

/**
 * @template {{ close: () => Promise<void> }} N
 * @template {object} O
 * @param {{ name(): string, launch(opciones: O & { timeout: number }): Promise<N> }} tipo
 * @param {O} opciones
 * @param {string} prueba
 * @param {{ recursos?: ReturnType<typeof recursosDelCaso>, plazoMs?: number, margenMs?: number }} [registro]
 * @returns {Promise<N>}
 */
export function lanzarConPlazo(
  tipo,
  opciones,
  prueba,
  { recursos, plazoMs = PLAZO_DE_ARRANQUE_MS, margenMs = MARGEN_DE_RESPALDO_MS } = {},
) {
  const motor = tipo.name();
  const paso = `el navegador ${motor} no llegó a arrancar en «${prueba}»`;
  const lanzar = () =>
    arrancarConPlazo(() => tipo.launch({ ...opciones, timeout: plazoMs }), paso, plazoMs, { margenMs, recursos });
  return recursos
    ? recursos.durante(`arrancando el navegador ${motor} en «${prueba}»`, () =>
        abrirNavegador(recursos, `el navegador ${motor}`, lanzar),
      )
    : lanzar();
}

/**
 * @param {ReturnType<typeof recursosDelCaso> | undefined} recursos
 */
function vigilarSiSePuede(recursos) {
  try {
    return vigilarHijos(recursos);
  } catch {
    return undefined;
  }
}

/**
 * @param {Error} fallo
 * @param {Vigilancia | undefined} vigilancia
 * @returns {Promise<Error>}
 */
async function trasTerminarLoArrancado(fallo, vigilancia) {
  try {
    if (!vigilancia) {
      throw new Error('no se pudieron ver los procesos de antes del arranque');
    }
    await forzarProcesos(vigilancia.nuevos());
    return fallo;
  } catch (error) {
    return new AggregateError(
      [fallo, error],
      `${fallo.message}; sus procesos pueden seguir vivos: ${errorComoTexto(error)}`,
    );
  }
}

/**
 * @template {{ close: () => Promise<void> }} N
 * @param {() => Promise<N>} lanzar
 * @param {string} paso
 * @param {number} plazoMs
 * @param {{ margenMs?: number, recursos?: ReturnType<typeof recursosDelCaso> | undefined }} [respaldo]
 * @returns {Promise<N>}
 */
export async function arrancarConPlazo(lanzar, paso, plazoMs, { margenMs = MARGEN_DE_RESPALDO_MS, recursos } = {}) {
  const vigilancia = vigilarSiSePuede(recursos);
  let respondio = false;
  const arranque = Promise.resolve().then(lanzar);
  const marcar = () => {
    respondio = true;
  };
  arranque.then(marcar, marcar);
  const conMotivo = arranque.catch((error) => {
    throw new Error(`${paso}: ${errorComoTexto(error)}`, { cause: error });
  });
  try {
    return await conPlazo(conMotivo, plazoMs + margenMs, paso);
  } catch (error) {
    if (respondio) {
      throw error;
    }
    arranque.then(
      (tardio) =>
        conPlazo(
          Promise.resolve().then(() => tardio.close()),
          PLAZO_DE_CIERRE_MS,
          'no terminó de cerrarse',
        ).catch((fallo) => avisarDelCierre(`${paso}; llegó tarde y no se cerró: ${errorComoTexto(fallo)}`)),
      () => undefined,
    );
    throw await trasTerminarLoArrancado(
      new Error(`${paso} (plazo de ${plazoMs} ms; Playwright no respondió en ${margenMs} ms más)`),
      vigilancia,
    );
  } finally {
    vigilancia?.dejar();
  }
}

/**
 * @param {string} motivo
 */
export function avisarDelCierre(motivo) {
  console.error(motivo);
  process.exitCode = 1;
}

/**
 * @param {() => unknown} cerrar
 * @param {string} paso
 * @param {number} [plazoMs]
 */
export async function cerrarSinSustituir(cerrar, paso, plazoMs = PLAZO_DE_CIERRE_MS) {
  try {
    const cierre = cerrar();
    await (cierre instanceof Promise && CON_PLAZO_PROPIO.has(cierre)
      ? cierre
      : conPlazo(Promise.resolve(cierre), plazoMs, paso));
  } catch (error) {
    avisarDelCierre(errorComoTexto(error));
  }
}

/**
 * @param {import('node:http').Server} servidor
 * @returns {Promise<void>}
 */
export function cerrarServidor(servidor) {
  return new Promise((resolver, rechazar) => {
    servidor.close((error) =>
      error && /** @type {NodeJS.ErrnoException} */ (error).code !== 'ERR_SERVER_NOT_RUNNING'
        ? rechazar(error)
        : resolver(),
    );
    servidor.closeAllConnections();
  });
}
