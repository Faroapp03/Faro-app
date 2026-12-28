import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as pausa } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { listarConPs } from '../../scripts/detener-arbol.ts';
import {
  descendientesDe,
  ESTADO,
  SALIDA_POR_CIERRE_FORZADO,
  SALIDA_POR_LIMITE_DE_EJECUCION,
} from './presupuesto-plazo.mjs';
import { ahora } from './presupuesto-servidor.mjs';

const LIMITE_MS = 1500;
const MARGEN_MS = 1000;
const PREPARACION_MS = 1000;
const ARRANQUE_MS = 500;
const LIMITE_DE_EJECUCION_MS = PREPARACION_MS + ARRANQUE_MS + LIMITE_MS + MARGEN_MS;
const HOLGURA_MS = 1500;
const TOPE_DEL_HIJO_MS = 15_000;
const ARNES = fileURLToPath(new URL('./presupuesto-rendimiento.mjs', import.meta.url));
const DOBLES = new URL('./presupuesto-proceso-dobles.mjs', import.meta.url).href;
const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const NOMBRE = 'doble';
const RECORRIDO_MS = 50;
const TOPE_DE_COMPROBACION_MS = 500;

function vivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function anotarIdentidades(procesos, identidades) {
  const sinIdentidad = [...procesos].filter((pid) => !identidades.has(pid));
  if (!sinIdentidad.length) {
    return;
  }
  const tabla = listarConPs();
  for (const pid of sinIdentidad) {
    const visto = tabla.get(pid);
    identidades.set(pid, visto && !visto.terminado ? visto : null);
  }
}

function terminarLosMismos(identidades) {
  const tabla = listarConPs();
  for (const visto of identidades.values()) {
    if (!visto) {
      continue;
    }
    const actual = tabla.get(visto.pid);
    if (actual && !actual.terminado && actual.inicio === visto.inicio) {
      try {
        process.kill(visto.pid, 'SIGKILL');
      } catch {}
    }
  }
}

const escuchando = (puerto) =>
  new Promise((ok) => {
    const conexion = connect(puerto, '127.0.0.1');
    conexion.once('connect', () => {
      conexion.destroy();
      ok(true);
    });
    conexion.once('error', () => ok(false));
  });

const ordenDelHijo = (salida) => [
  `--import=${DOBLES}`,
  ARNES,
  '--artefacto',
  `${NOMBRE}=${salida}`,
  '--motor',
  'chromium',
  '--condicion',
  'escritorio',
  '--escenario',
  'inicio',
  '--salida',
  salida,
];

const entornoDelHijo = (modo, salida) => ({
  ...process.env,
  PRESUPUESTO_DOBLE_MODO: modo,
  PRESUPUESTO_DOBLE_LIMITE_MS: String(LIMITE_MS),
  PRESUPUESTO_DOBLE_MARGEN_MS: String(MARGEN_MS),
  PRESUPUESTO_DOBLE_PREPARACION_MS: String(PREPARACION_MS),
  PRESUPUESTO_DOBLE_ARRANQUE_MS: String(ARRANQUE_MS),
  PLAYWRIGHT_BROWSERS_PATH: join(salida, 'sin-navegadores'),
});

function lanzar(modo, prueba) {
  const salida = mkdtempSync(join(tmpdir(), 'faro-presupuesto-limpieza-'));
  prueba.after(() => rmSync(salida, { recursive: true, force: true }));
  const inicio = ahora();
  const hijo = spawn(process.execPath, ordenDelHijo(salida), {
    cwd: RAIZ,
    env: entornoDelHijo(modo, salida),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const procesos = new Set();
  const identidades = new Map();
  const puertos = new Set();
  let texto = '';
  let errores = '';
  hijo.stdout.on('data', (trozo) => {
    texto += trozo;
    for (const [, clase, numero] of texto.matchAll(/^(PROCESO|PUERTO) (\d+)\n/gmu)) {
      (clase === 'PROCESO' ? procesos : puertos).add(Number(numero));
    }
    anotarIdentidades(procesos, identidades);
  });
  hijo.stderr.on('data', (trozo) => {
    errores += trozo;
  });
  const recorrido = setInterval(() => {
    for (const pid of descendientesDe(hijo.pid)) {
      procesos.add(pid);
    }
    anotarIdentidades(procesos, identidades);
  }, RECORRIDO_MS);
  let matado = false;
  const tope = setTimeout(() => {
    matado = true;
    for (const pid of descendientesDe(hijo.pid)) {
      procesos.add(pid);
    }
    anotarIdentidades(procesos, identidades);
    terminarLosMismos(identidades);
    hijo.kill('SIGKILL');
  }, TOPE_DEL_HIJO_MS);
  const fin = new Promise((ok) => {
    hijo.once('exit', () => {
      clearTimeout(tope);
      clearInterval(recorrido);
    });
    hijo.once('close', (codigo, senal) => {
      const anunciados = new Set([...texto.matchAll(/^PROCESO (\d+)\n/gmu)].map((m) => Number(m[1])));
      ok({ codigo, senal, ms: ahora() - inicio, matado, errores, procesos, anunciados, identidades, puertos });
    });
  });
  return { hijo, fin, salida };
}

function documentoDe(salida) {
  const ruta = join(salida, `presupuesto-${NOMBRE}.json`);
  assert.ok(existsSync(ruta), 'El arnés ha escrito el JSON');
  assert.ok(existsSync(join(salida, `presupuesto-${NOMBRE}.md`)), 'El arnés ha escrito el resumen');
  return JSON.parse(readFileSync(ruta, 'utf8'));
}

async function sinNadaVivo({ procesos, anunciados, identidades, puertos }, hijo, { navegador = true } = {}) {
  assert.equal(vivo(hijo.pid), false, 'El proceso del arnés ya no existe');
  if (navegador) {
    assert.equal(anunciados.size, 2, `Se han visto el navegador simulado y su nieto: ${[...anunciados]}`);
  }
  const descendientesVivos = () => {
    const tabla = listarConPs();
    return [...procesos].filter((pid) => {
      const actual = tabla.get(pid);
      const visto = identidades.get(pid);
      return actual && !actual.terminado && (visto === undefined || actual.inicio === visto?.inicio);
    });
  };
  const limite = performance.now() + TOPE_DE_COMPROBACION_MS;
  let vivos = descendientesVivos();
  while (vivos.length && performance.now() < limite) {
    await pausa(RECORRIDO_MS);
    vivos = descendientesVivos();
  }
  if (vivos.length) {
    terminarLosMismos(identidades);
  }
  assert.deepEqual(vivos, [], 'Ningún descendiente del arnés sigue vivo');
  assert.ok(puertos.size >= 1, 'Se han visto los servidores');
  const abiertos = [];
  for (const puerto of puertos) {
    if (await escuchando(puerto)) {
      abiertos.push(puerto);
    }
  }
  assert.deepEqual(abiertos, [], 'Ningún puerto de los servidores acepta conexiones');
}

for (const [modo, fase, dicho] of [
  ['colgado-preparacion', `preparación ${NOMBRE}`, 'la preparación'],
  ['colgado-arranque', 'arranque chromium · escritorio', 'el arranque'],
]) {
  test(`colgada en ${dicho}, vence el límite de la ejecución completa: JSON con la fase, salida 4 y nada vivo`, async (prueba) => {
    const { hijo, fin, salida } = lanzar(modo, prueba);
    const terminado = await fin;
    prueba.diagnostic(
      `salida a los ${Math.round(terminado.ms)} ms (límite de la ejecución: ${LIMITE_DE_EJECUCION_MS} ms)`,
    );
    assert.equal(
      terminado.matado,
      false,
      `El proceso termina dentro del límite de la ejecución más el margen: ${terminado.errores}`,
    );
    assert.ok(terminado.ms >= LIMITE_DE_EJECUCION_MS, `No corta antes del límite de la ejecución: ${terminado.ms} ms`);
    assert.ok(
      terminado.ms <= LIMITE_DE_EJECUCION_MS + MARGEN_MS + HOLGURA_MS,
      `Corta al pasar el límite de la ejecución más el margen: ${terminado.ms} ms`,
    );
    assert.equal(terminado.codigo, SALIDA_POR_LIMITE_DE_EJECUCION, 'Sale con el código del límite de la ejecución');
    const documento = documentoDe(salida);
    assert.equal(documento.limiteDeEjecucionVencido?.fase, fase, 'El JSON dice en qué fase venció');
    assert.equal(documento.fase, fase);
    assert.equal(documento.plazo.limiteDeEjecucionMs, LIMITE_DE_EJECUCION_MS);
    assert.ok(documento.limpieza.procesosTerminados.length >= 2, 'El JSON dice qué procesos se terminaron');
    await sinNadaVivo(terminado, hijo);
  });
}

test('colgada en el escenario, el vigilante del escenario corta: JSON con lo medido, salida 3 y nada vivo', async (prueba) => {
  const { hijo, fin, salida } = lanzar('colgado', prueba);
  const terminado = await fin;
  prueba.diagnostic(`salida a los ${Math.round(terminado.ms)} ms`);
  assert.equal(terminado.matado, false, `El proceso termina dentro del límite más el margen: ${terminado.errores}`);
  assert.ok(terminado.ms <= LIMITE_DE_EJECUCION_MS + HOLGURA_MS, `Corta a tiempo: ${terminado.ms} ms`);
  assert.equal(terminado.codigo, SALIDA_POR_CIERRE_FORZADO, 'Sale con el código del cierre forzado');
  const documento = documentoDe(salida);
  assert.equal(documento.fase, 'escenario inicio', 'El JSON dice en qué fase se cortó');
  assert.equal(documento.cierreForzado, 'escenario inicio');
  const medida = documento.resultados.escritorio.chromium.inicio;
  assert.equal(medida?.estado, ESTADO.enCurso, 'Lo medido hasta el corte queda escrito, «en curso»');
  assert.equal(medida.hitos.interfaz.alcanzado, true, 'Con el hito alcanzado');
  await sinNadaVivo(terminado, hijo);
});

test('colgada en el cierre del navegador, el vigilante del cierre corta: JSON con la medida, salida 3 y nada vivo', async (prueba) => {
  const { hijo, fin, salida } = lanzar('colgado-cierre', prueba);
  const terminado = await fin;
  prueba.diagnostic(`salida a los ${Math.round(terminado.ms)} ms`);
  assert.equal(terminado.matado, false, `El proceso termina dentro del límite más el margen: ${terminado.errores}`);
  assert.ok(terminado.ms <= LIMITE_DE_EJECUCION_MS + HOLGURA_MS, `Corta a tiempo: ${terminado.ms} ms`);
  assert.equal(terminado.codigo, SALIDA_POR_CIERRE_FORZADO, 'Sale con el código del cierre forzado');
  const documento = documentoDe(salida);
  assert.equal(documento.fase, 'cierre chromium', 'El JSON dice en qué fase se cortó');
  assert.equal(documento.cierreForzado, 'navegador chromium');
  assert.equal(documento.resultados.escritorio.chromium.inicio?.estado, ESTADO.completa, 'La medida queda completa');
  await sinNadaVivo(terminado, hijo);
});

test('termina normal: salida 0 y ni el navegador simulado ni su nieto huérfano quedan vivos', async (prueba) => {
  const { hijo, fin, salida } = lanzar('normal', prueba);
  const terminado = await fin;
  assert.equal(terminado.matado, false, terminado.errores);
  assert.equal(terminado.codigo, 0, `Sale con 0: ${terminado.errores}`);
  const documento = documentoDe(salida);
  assert.equal(documento.resultados.escritorio.chromium.inicio?.estado, ESTADO.completa);
  assert.ok(documento.limpieza.procesosTerminados.length >= 1, 'El nieto huérfano se termina al acabar');
  await sinNadaVivo(terminado, hijo);
});
