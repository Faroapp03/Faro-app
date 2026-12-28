import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, firefox, webkit } from 'playwright-core';
import { IDENTIDAD_WEB } from '../../src/comun/identidad-web.ts';
import { versionDelServicio } from '../../web/scripts/version-del-servicio.js';
import { cargarArtefacto } from './artefacto.ts';
import { identidadAlArrancar } from './identidad-al-arrancar.ts';
import { CREDENCIALES_SINTETICAS } from './privado.ts';
import {
  abrirNavegador,
  arrancarConPlazo,
  avisarDelCierre,
  cerrarSinSustituir,
  conPlazo,
  conSusProcesos,
  forzarLosVistos,
  PLAZO_DE_ARRANQUE_MS,
} from './recursos-del-caso.mjs';

export { identidadAlArrancar, PLAZO_DE_ARRANQUE_MS };
export const MOTORES = { chromium, firefox, webkit };
const MOTORES_PREDETERMINADOS = ['chromium', 'firefox', 'webkit'];
export const PLAZO_MS = 90_000;
const CORTE_DE_TEXTO = 300;
export const recortar = (texto) => String(texto).slice(0, CORTE_DE_TEXTO);

export function argumentos(opcionesPropias = {}) {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      artefacto: { type: 'string', multiple: true },
      motor: { type: 'string', multiple: true },
      salida: { type: 'string' },
      ...opcionesPropias,
    },
    strict: true,
  });
  const artefactos = (values.artefacto ?? ['dist']).map((valor) => {
    const [nombre, carpeta] = valor.includes('=') ? valor.split(/=(.*)/su) : [valor.split('/').at(-1), valor];
    return { nombre, carpeta: resolve(carpeta) };
  });
  const motores = values.motor ?? MOTORES_PREDETERMINADOS;
  for (const motor of motores) {
    if (!(motor in MOTORES)) {
      throw new Error(`Motor desconocido: ${motor}`);
    }
  }
  return { ...values, artefactos, motores };
}

const ENTORNO_PERMITIDO = ['HOME', 'PATH', 'TMPDIR', 'LANG', 'LC_ALL', 'LD_LIBRARY_PATH', 'PLAYWRIGHT_BROWSERS_PATH'];

export function entornoDelNavegador(carpeta) {
  const entorno = Object.fromEntries(
    ENTORNO_PERMITIDO.flatMap((nombre) => (process.env[nombre] === undefined ? [] : [[nombre, process.env[nombre]]])),
  );
  return { ...entorno, MOZ_APP_DATA: join(carpeta, 'app'), MOZ_LOCAL_APP_DATA: join(carpeta, 'cache') };
}

async function forzarYAvisar(error, procesos) {
  const motivo = error instanceof Error ? error.message : String(error);
  try {
    await forzarLosVistos(procesos);
    avisarDelCierre(`${motivo}; se ha terminado su árbol de procesos`);
  } catch (fallo) {
    avisarDelCierre(`${motivo}; ${fallo instanceof Error ? fallo.message : String(fallo)}`);
  }
}

async function cerrarYRetirar(navegador, procesos, temporal, motor) {
  try {
    await conPlazo(navegador.close(), PLAZO_MS, `el navegador ${motor} no se cerró`);
  } catch (error) {
    await forzarYAvisar(error, procesos);
  }
  await retirarCarpetas(temporal, motor);
}

function carpetasDelNavegador(motor) {
  const temporal = mkdtempSync(join(realpathSync(tmpdir()), `faro-paquete-${motor}-`));
  mkdirSync(join(temporal, 'app'));
  mkdirSync(join(temporal, 'cache'));
  return temporal;
}

function retirarCarpetas(temporal, motor) {
  return cerrarSinSustituir(
    () => rmSync(temporal, { recursive: true, force: true }),
    `las carpetas del navegador ${motor} no se pudieron retirar`,
  );
}

export function arrancar(motor, { agente, otrosDeChromium, recursos } = {}) {
  const lanzar = (temporal) =>
    arrancarConPlazo(
      () =>
        MOTORES[motor].launch({
          headless: true,
          timeout: PLAZO_DE_ARRANQUE_MS,
          ...identidadAlArrancar(motor, otrosDeChromium, agente),
          env: entornoDelNavegador(temporal),
        }),
      `el navegador ${motor} no llegó a arrancar`,
      PLAZO_DE_ARRANQUE_MS,
      { recursos },
    );
  return recursos ? arrancarEnElCaso(motor, lanzar, recursos) : arrancarSinCaso(motor, lanzar);
}

async function arrancarSinCaso(motor, lanzar) {
  const temporal = carpetasDelNavegador(motor);
  try {
    const { recurso: navegador, procesos } = await conSusProcesos(() => lanzar(temporal));
    return {
      navegador,
      temporal,
      recursos: undefined,
      cerrar: () => cerrarYRetirar(navegador, procesos, temporal, motor),
    };
  } catch (error) {
    await retirarCarpetas(temporal, motor);
    throw error;
  }
}

async function arrancarEnElCaso(motor, lanzar, recursos) {
  const temporal = await recursos.abrir(
    `las carpetas del navegador ${motor}`,
    () => carpetasDelNavegador(motor),
    (ruta) => rmSync(ruta, { recursive: true, force: true }),
  );
  const navegador = await recursos.durante(`arrancando el navegador ${motor}`, () =>
    abrirNavegador(recursos, `el navegador ${motor}`, () => lanzar(temporal)),
  );
  return {
    navegador,
    temporal,
    recursos,
    cerrar: async () => {
      await cerrarSinSustituir(() => recursos.cerrar(navegador), `el navegador ${motor} no se cerró`);
      await cerrarSinSustituir(
        () => recursos.cerrar(temporal),
        `las carpetas del navegador ${motor} no se pudieron retirar`,
      );
    },
  };
}

export function abrirPerfil(motor, carpeta, origen) {
  return conPlazo(
    MOTORES[motor].launchPersistentContext(join(carpeta, 'perfil'), {
      headless: true,
      timeout: PLAZO_DE_ARRANQUE_MS,
      ...OPCIONES_DE_CONTEXTO,
      httpCredentials: { ...CREDENCIALES_SINTETICAS, origin: origen },
      ...identidadAlArrancar(motor),
      env: entornoDelNavegador(carpeta),
    }),
    PLAZO_DE_ARRANQUE_MS,
    `el navegador ${motor} no llegó a arrancar con su perfil`,
  );
}

export const OPCIONES_DE_CONTEXTO = Object.freeze({
  userAgent: IDENTIDAD_WEB['User-Agent'],
  viewport: { width: 1280, height: 900 },
  locale: 'es',
  timezoneId: 'Europe/Madrid',
  reducedMotion: 'reduce',
  colorScheme: 'light',
  serviceWorkers: 'allow',
  extraHTTPHeaders: { ...IDENTIDAD_WEB },
});

export function contextoLimpio(navegador) {
  return navegador.newContext(OPCIONES_DE_CONTEXTO);
}

export function preferenciasDelRecorrido() {
  const fijadas = { 'faro-idioma': 'es', 'faro-modo-elegido': 'ia-off' };
  globalThis.__faroPreferenciasAlCargar = {};
  for (const [clave, valor] of Object.entries(fijadas)) {
    globalThis.__faroPreferenciasAlCargar[clave] = localStorage.getItem(clave);
    localStorage.setItem(clave, valor);
  }
}

export async function contextoDelRecorrido(navegador, origen, otras = {}) {
  const contexto = await navegador.newContext({
    ...OPCIONES_DE_CONTEXTO,
    ...otras,
    httpCredentials: { ...CREDENCIALES_SINTETICAS, origin: origen },
  });
  await contexto.addInitScript(preferenciasDelRecorrido);
  return contexto;
}

/**
 * @param {import('playwright-core').Page} pagina
 * @param {string} origen
 * @param {number} plazoMs
 * @param {() => string} [peticiones]
 * @returns {Promise<number>}
 */
export async function instalarServiceWorker(pagina, origen, plazoMs, peticiones) {
  try {
    await pagina.goto(`${origen}inicio.html`, { timeout: plazoMs });
    await conPlazo(pagina.evaluate(instalacionVigilada), plazoMs, 'el service worker no se pudo registrar');
    const instalacionMs = await esperarInstalacionTerminada(pagina);
    await pagina.reload({ timeout: plazoMs });
    await pagina.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: plazoMs });
    return instalacionMs;
  } catch (error) {
    if (!peticiones) {
      throw error;
    }
    const mensaje = error instanceof Error ? error.message : String(error);
    throw new Error(`${mensaje}; peticiones al servidor: ${peticiones()}`, { cause: error });
  }
}

async function instalacionVigilada() {
  const inicio = performance.now();
  const ciclo = [];
  globalThis.__faroCicloDelServiceWorker = ciclo;
  const registro = await navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' });
  const trabajador = registro.installing ?? registro.waiting ?? registro.active;
  const anotar = () => ciclo.push(`${trabajador.state} a los ${Math.round(performance.now() - inicio)} ms`);
  anotar();
  globalThis.__faroInstalacionTerminada = new Promise((terminar) => {
    const mirar = () => {
      if (trabajador.state === 'activated' || trabajador.state === 'redundant') {
        terminar({ estado: trabajador.state, ms: performance.now() - inicio, ciclo });
      }
    };
    trabajador.addEventListener('statechange', () => {
      anotar();
      mirar();
    });
    mirar();
  });
  return true;
}

/**
 * @param {import('playwright-core').Page} pagina
 */
export async function esperarInstalacionTerminada(pagina) {
  let final;
  try {
    final = await conPlazo(
      pagina.evaluate(() => globalThis.__faroInstalacionTerminada),
      TOPE_DE_INSTALACION_MS,
      'tope agotado',
    );
  } catch (error) {
    const motivo = error instanceof Error ? error.message.split('\n')[0] : String(error);
    throw new Error(
      `la instalación del service worker no terminó: ${motivo} sin activated ni redundant; ` +
        `${await cicloYRegistro(pagina)}`,
      { cause: error },
    );
  }
  if (final.estado === 'redundant') {
    throw new Error(
      `la instalación del service worker falló: quedó redundant a los ${Math.round(final.ms)} ms, sin agotar el ` +
        `tope de ${TOPE_DE_INSTALACION_MS} ms; ciclo: ${final.ciclo.join(', ')}`,
    );
  }
  return final.ms;
}

const PLAZO_DEL_DIAGNOSTICO_MS = 2_000;

/**
 * @param {import('playwright-core').Page} pagina
 */
async function cicloYRegistro(pagina) {
  try {
    return await conPlazo(
      pagina.evaluate(async () => {
        const ciclo = globalThis.__faroCicloDelServiceWorker;
        const anotado = ciclo ? `ciclo: ${ciclo.join(', ')}; ` : '';
        const registro = await navigator.serviceWorker.getRegistration();
        if (!registro) {
          return `${anotado}registro: ninguno`;
        }
        const { installing, waiting, active } = registro;
        return `${anotado}registro: instalándose ${installing?.state ?? 'ninguno'}, en espera ${waiting?.state ?? 'ninguno'}, activo ${active?.state ?? 'ninguno'}`;
      }),
      PLAZO_DEL_DIAGNOSTICO_MS,
      'el estado del registro no se pudo leer',
    );
  } catch (error) {
    return error instanceof Error ? error.message.split('\n')[0] : String(error);
  }
}

export const PEOR_INSTALACION_MEDIDA_MS = 354;
export const TOPE_DE_INSTALACION_MS = 30_000;

async function servicioActivado() {
  for (;;) {
    const { active } = await navigator.serviceWorker.ready;
    if (active?.state === 'activated') {
      return true;
    }
    await new Promise((seguir) => active?.addEventListener('statechange', seguir, { once: true }));
  }
}

export async function esperarServiceWorkerActivado(pagina) {
  try {
    await pagina.waitForFunction(servicioActivado, undefined, { timeout: PLAZO_MS, polling: 100 });
  } catch (error) {
    const motivo = error instanceof Error ? error.message.split('\n')[0] : String(error);
    throw new Error(
      `el service worker no llegó a activarse: tope agotado (${PLAZO_MS} ms); ${await cicloYRegistro(pagina)}: ${motivo}`,
      { cause: error },
    );
  }
  return 'activated';
}

export function construccionEnsayada(carpeta) {
  const fuente = readFileSync(join(carpeta, 'web/service-worker.js'), 'utf8');
  const version = versionDelServicio(fuente);
  const sha256Artefacto = createHash('sha256')
    .update(readFileSync(join(carpeta, 'artefacto.json')))
    .digest('hex');
  const construccion = { carpeta, version, sha256Artefacto };
  console.log(`Construcción ensayada: ${JSON.stringify(construccion)}`);
  return construccion;
}

const LINEA_DE_FIRMAS = /^var FIRMAS = .*;$/gmu;

/**
 * @param {string} fuente
 * @returns {string}
 */
export function sinLasFirmasDeLaConstruccion(fuente) {
  if (fuente.match(LINEA_DE_FIRMAS)?.length !== 1) {
    throw new Error('service-worker.js no declara FIRMAS una sola vez en su línea generada');
  }
  return fuente.replace(LINEA_DE_FIRMAS, 'var FIRMAS = [];');
}

function workerDe(artefacto) {
  const ruta = join(artefacto.directorio, 'worker/worker.mjs');
  return {
    destino: artefacto.destino ?? 'privado',
    carpeta: artefacto.directorio,
    ruta,
    sha256: createHash('sha256').update(readFileSync(ruta)).digest('hex'),
    sha256Artefacto: createHash('sha256')
      .update(readFileSync(join(artefacto.directorio, 'artefacto.json')))
      .digest('hex'),
  };
}

const versionDe = (artefacto) => versionDelServicio(artefacto.leer('web/service-worker.js').toString('utf8'));

export async function servible(carpeta, conWorkerPrivado, { mismaRevision = false, cargar = cargarArtefacto } = {}) {
  const artefacto = await cargar(carpeta);
  if (artefacto.destino !== 'oficial') {
    const privado = {
      ...workerDe(artefacto),
      worker: artefacto.worker,
      revisionCodigo: artefacto.resumen.revisionCodigo,
      version: versionDe(artefacto),
    };
    return { artefacto, servidor: `Worker ${artefacto.destino ?? 'privado'} propio`, privado, oficial: null };
  }
  if (!conWorkerPrivado) {
    throw new Error(`${carpeta} es una construcción oficial: indica --worker-privado <dist> para servir su web`);
  }
  const carpetaPrivada = resolve(conWorkerPrivado);
  const privado = await cargar(carpetaPrivada);
  const [revision, revisionPrivada] = [artefacto, privado].map((a) => a.resumen.revisionCodigo);
  const [version, versionPrivada] = [artefacto, privado].map(versionDe);
  if (mismaRevision && revisionPrivada !== revision) {
    throw new Error(
      `El Worker privado de ${carpetaPrivada} es de otra revisión (${revisionPrivada}) que ${carpeta} (${revision})`,
    );
  }
  if (mismaRevision && (version === null || versionPrivada !== version)) {
    throw new Error(
      `El Worker privado de ${carpetaPrivada} es de otra VERSION (${versionPrivada}) que ${carpeta} (${version})`,
    );
  }
  return {
    artefacto: { ...artefacto, worker: privado.worker },
    servidor: `su web con el Worker privado de ${carpetaPrivada}`,
    privado: { ...workerDe(privado), worker: privado.worker, revisionCodigo: revisionPrivada, version: versionPrivada },
    oficial: { ...workerDe(artefacto), worker: artefacto.worker, fichas: artefacto.fichas, leer: artefacto.leer },
  };
}

export function workerPrivadoDe(valores, nombre, nombres) {
  const lista = [valores ?? []].flat();
  const conNombre = lista.filter((valor) => /^[\w-]+=/u.test(valor));
  for (const valor of conNombre) {
    const suyo = valor.slice(0, valor.indexOf('='));
    if (!nombres.includes(suyo)) {
      throw new Error(`--worker-privado ${valor}: ninguna construcción se llama ${suyo}`);
    }
  }
  const comunes = lista.filter((valor) => !conNombre.includes(valor));
  if (comunes.length > 0 && conNombre.length > 0) {
    throw new Error('En --worker-privado no se mezclan valores con nombre y sin nombre');
  }
  if (comunes.length > 0 && (nombres.length > 1 || comunes.length > 1)) {
    throw new Error('Con varias construcciones, cada --worker-privado lleva el nombre de la suya: nombre=<dist>');
  }
  const propio = conNombre.find((valor) => valor.startsWith(`${nombre}=`));
  return propio ? propio.slice(nombre.length + 1) : comunes[0];
}

export async function respuestaDeFaro(pagina, antes, plazo = PLAZO_MS) {
  await pagina.waitForFunction(
    (previos) => {
      const deFaro = document.querySelectorAll('#conversacion .rc-mensaje[data-autor="faro"]');
      const ultimo = deFaro[deFaro.length - 1];
      return (
        deFaro.length > previos &&
        [...ultimo.querySelectorAll('[data-estado]')].every((bloque) => bloque.dataset.estado === 'hecho')
      );
    },
    antes,
    { timeout: plazo },
  );
  return pagina.locator('#conversacion .rc-mensaje[data-autor="faro"]').last().innerText();
}

export const PRIMER_MENSAJE = 'Soy conductor de autobús urbano';

export const RESPUESTA_DEL_MOTOR = [
  '.rc-eleccion-acciones > button.rc-boton-principal:not([disabled]):visible',
  '.rc-acciones > button.rc-boton-principal[type="submit"]:not([disabled]):visible',
  '#sugerencias:not([hidden]) .rc-sugerencia:not([disabled]):visible',
  '.rc-cuerpo[data-paso="3"]',
].join(', ');

export async function primerMensaje(pagina, plazo = PLAZO_MS) {
  await pagina.locator('#conversacion .rc-mensaje').first().waitFor({ timeout: PLAZO_MS });
  const antes = await pagina.locator('#conversacion .rc-mensaje[data-autor="faro"]').count();
  await pagina.locator('#mensaje').fill(PRIMER_MENSAJE);
  await pagina.locator('#mensaje').press('Enter');
  await pagina.locator(RESPUESTA_DEL_MOTOR).first().waitFor({ state: 'visible', timeout: plazo });
  return respuestaDeFaro(pagina, antes, plazo);
}

export async function ultimoDeFaro(pagina) {
  const mensajes = pagina.locator('#conversacion .rc-mensaje[data-autor="faro"]');
  return (await mensajes.count()) ? mensajes.last().innerText() : null;
}
