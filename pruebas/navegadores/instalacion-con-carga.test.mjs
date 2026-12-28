import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { availableParallelism } from 'node:os';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { webConstruida } from '../ayudas/web-construida.ts';
import { PEOR_INSTALACION_MEDIDA_MS, TOPE_DE_INSTALACION_MS } from './paquete-comun.mjs';
import { recursosDelCaso } from './recursos-del-caso.mjs';

webConstruida();
const PRUEBA = fileURLToPath(new URL('recorrido-en-la-copia.test.mjs', import.meta.url));
const PRECARGAS = ['../ayudas/sin-red.ts', '../ayudas/motor-construido.ts'].map(
  (ruta) => `--import=${new URL(ruta, import.meta.url).href}`,
);
const PROCESOS_DE_CARGA = availableParallelism();
const INSTALACIONES = 12;
const PLAZO_DEL_CASO_MS = 300_000;
const VARIACION_ENTRE_REPETICIONES = 3;
const LIMITE_MEDIDO_MS = PEOR_INSTALACION_MEDIDA_MS * VARIACION_ENTRE_REPETICIONES;
const INSTALADO = /^(\S+ \S+): el service worker se instaló en (\d+) ms$/gmu;

/** @param {import('node:child_process').ChildProcess} proceso */
function terminar(proceso) {
  if (proceso.exitCode === null && proceso.signalCode === null) {
    const salida = once(proceso, 'exit');
    process.kill(proceso.pid, 'SIGTERM');
    return salida;
  }
}

async function cargarLaMaquina(recursos) {
  const carga = [];
  for (let i = 0; i < PROCESOS_DE_CARGA; i++) {
    carga.push(await recursos.abrir(`el proceso de carga ${i + 1}`, () => spawn('yes', { stdio: 'ignore' }), terminar));
  }
  return carga;
}

test(`con ${PROCESOS_DE_CARGA} procesos al 100 % de CPU, cada instalación del service worker termina dentro de lo medido`, {
  timeout: PLAZO_DEL_CASO_MS,
}, async (t) => {
  const recursos = recursosDelCaso(t);
  const carga = await cargarLaMaquina(recursos);
  const prueba = await recursos.abrir(
    'recorrido-en-la-copia.test.mjs',
    () =>
      spawn(process.execPath, ['--test', '--test-concurrency=1', PRUEBA], {
        env: { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS, ...PRECARGAS].filter(Boolean).join(' ') },
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    (proceso) => {
      if (proceso.exitCode === null && proceso.signalCode === null) {
        process.kill(proceso.pid, 'SIGTERM');
      }
    },
  );
  let salida = '';
  prueba.stdout.setEncoding('utf8').on('data', (trozo) => (salida += trozo));
  prueba.stderr.setEncoding('utf8').on('data', (trozo) => (salida += trozo));
  const [codigo] = await once(prueba, 'exit');

  assert.ok(
    carga.every((proceso) => proceso.exitCode === null && proceso.signalCode === null),
    'la carga siguió durante toda la prueba',
  );
  assert.equal(codigo, 0, `recorrido-en-la-copia.test.mjs falló con la CPU saturada:\n${salida}`);
  const medidas = [...salida.matchAll(INSTALADO)].map(([, caso, ms]) => ({ caso, ms: Number(ms) }));
  assert.equal(medidas.length, INSTALACIONES, `no están todas las instalaciones:\n${salida}`);
  for (const { caso, ms } of medidas) {
    assert.ok(
      ms <= LIMITE_MEDIDO_MS,
      `${caso}: ${ms} ms, más de ${LIMITE_MEDIDO_MS} ms (${PEOR_INSTALACION_MEDIDA_MS} ms medidos × ${VARIACION_ENTRE_REPETICIONES})`,
    );
  }
  const peor = Math.max(...medidas.map(({ ms }) => ms));
  console.log(
    `${medidas.map(({ caso, ms }) => `${caso}: ${ms} ms`).join('\n')}\n` +
      `Peor instalación con ${PROCESOS_DE_CARGA} procesos de carga: ${peor} ms (peor medida escrita: ` +
      `${PEOR_INSTALACION_MEDIDA_MS} ms; tope: ${TOPE_DE_INSTALACION_MS} ms)`,
  );
});
