import assert from 'node:assert/strict';
import { devices } from 'playwright-core';
import { IDENTIDAD_WEB } from '../../src/comun/identidad-web.ts';
import { CERTIFICADO_DEL_ENSAYO_EN_CHROMIUM, contextoConCache, credencialesDelContexto } from './cache-fiel.mjs';
import { arrancar, OPCIONES_DE_CONTEXTO } from './paquete-comun.mjs';

const MS_POR_MINUTO = 60_000;
const BITS_POR_BYTE = 8;
const CPU_MOVIL = 4;
const PLAZO_ESCRITORIO_MIN = 2;
const PLAZO_4G_MIN = 20;
const PLAZO_3G_MIN = 45;
const LIMITE_ESCRITORIO_MIN = 2;
const LIMITE_SEGUNDA_VISITA_MIN = 4;
const LIMITE_4G_MIN = 10;
const LIMITE_3G_MIN = 40;
export const DISPOSITIVO = 'Pixel 7';

const ESCRITORIO = {
  movil: false,
  bajada: null,
  latenciaMs: 0,
  cpu: null,
  plazoMs: PLAZO_ESCRITORIO_MIN * MS_POR_MINUTO,
  limiteTotalMs: LIMITE_ESCRITORIO_MIN * MS_POR_MINUTO,
};
export const CONDICIONES = Object.freeze({
  escritorio: ESCRITORIO,
  'segunda-visita': { ...ESCRITORIO, segundaVisita: true, limiteTotalMs: LIMITE_SEGUNDA_VISITA_MIN * MS_POR_MINUTO },
  'movil-4g-lenta': {
    movil: true,
    bajada: 1_600_000,
    latenciaMs: 150,
    cpu: CPU_MOVIL,
    plazoMs: PLAZO_4G_MIN * MS_POR_MINUTO,
    limiteTotalMs: LIMITE_4G_MIN * MS_POR_MINUTO,
  },
  'movil-3g': {
    movil: true,
    bajada: 400_000,
    latenciaMs: 400,
    cpu: CPU_MOVIL,
    plazoMs: PLAZO_3G_MIN * MS_POR_MINUTO,
    limiteTotalMs: LIMITE_3G_MIN * MS_POR_MINUTO,
  },
});

export const bytesPorSegundo = (condicion) => (condicion.bajada ? condicion.bajada / BITS_POR_BYTE : null);

const SISTEMA_DE_ESCRITORIO = /\(Windows NT 10\.0; Win64; x64\)/u;
const FINAL_DE_ESCRITORIO = / Safari\/537\.36$/u;

export function identidadMovil() {
  const agente = IDENTIDAD_WEB['User-Agent'];
  assert.match(agente, SISTEMA_DE_ESCRITORIO, 'La identidad web ya no es la de Chrome en Windows');
  assert.match(agente, FINAL_DE_ESCRITORIO, 'La identidad web ya no es la de Chrome en Windows');
  return Object.freeze({
    ...IDENTIDAD_WEB,
    'User-Agent': agente
      .replace(SISTEMA_DE_ESCRITORIO, '(Linux; Android 10; K)')
      .replace(FINAL_DE_ESCRITORIO, ' Mobile Safari/537.36'),
    'sec-ch-ua-mobile': '?1',
    'sec-ch-ua-platform': '"Android"',
  });
}

export const identidadDe = (condicion) => (condicion.movil ? identidadMovil() : IDENTIDAD_WEB);

export const arrancarCon = (motor, condicion, recursos) =>
  arrancar(motor, {
    agente: identidadDe(condicion)['User-Agent'],
    otrosDeChromium: [CERTIFICADO_DEL_ENSAYO_EN_CHROMIUM],
    recursos,
  });

export function emulacionMovil(motor) {
  const { userAgent: _agente, defaultBrowserType: _motor, isMobile, ...pantalla } = devices[DISPOSITIVO];
  return motor === 'firefox' ? pantalla : { ...pantalla, isMobile };
}

function marcarCopia() {
  const marcas = { activado: null, paquete: null, progresos: 0 };
  Object.defineProperty(window, '__presupuesto', { value: marcas });
  const ahora = () => performance.timeOrigin + performance.now();
  localStorage.setItem('faro-idioma', 'es');
  localStorage.setItem('faro-modo-elegido', 'ia-off');
  if (!navigator.serviceWorker) {
    return;
  }
  navigator.serviceWorker.ready.then(({ active }) => {
    const ver = () => {
      marcas.activado ??= active?.state === 'activated' ? ahora() : null;
    };
    ver();
    active?.addEventListener('statechange', ver);
  });
  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    if (data?.type === 'PROGRESO_DEL_PAQUETE') {
      marcas.progresos += 1;
    }
    if (data?.type === 'ESTADO_DEL_PAQUETE' && marcas.paquete === null) {
      marcas.paquete = { t: ahora(), completo: data.completo === true, version: String(data.version) };
    }
  });
}

export async function contextoDelEnsayo(sesion, { motor, condicion, origen }) {
  const identidad = identidadDe(condicion);
  const contexto = await contextoConCache(sesion, motor, {
    ...OPCIONES_DE_CONTEXTO,
    ...(condicion.movil ? emulacionMovil(motor) : {}),
    userAgent: identidad['User-Agent'],
    extraHTTPHeaders: { ...identidad },
    ignoreHTTPSErrors: true,
    ...credencialesDelContexto(motor, origen),
  });
  await contexto.addInitScript(marcarCopia);
  return contexto;
}

export async function limitarCpu(contexto, pagina, { motor, condicion }) {
  if (!condicion.cpu) {
    return 'sin limitar';
  }
  if (motor !== 'chromium') {
    return `sin limitar: ${motor} no ofrece limitación de CPU en Playwright`;
  }
  const sesion = await contexto.newCDPSession(pagina);
  await sesion.send('Emulation.setCPUThrottlingRate', { rate: condicion.cpu });
  return `${condicion.cpu}× en el hilo principal de la página (Workers y service worker sin limitar)`;
}
