import assert from 'node:assert/strict';
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { FalloDeComprobacion } from '../../scripts/fallo-de-comprobacion.ts';
import { ejecutarPaso, type Paso } from '../../scripts/verificar.ts';
import { limpiarEnOrden, terminarLoAnotado } from '../ayudas/procesos-de-prueba.ts';
import { conPlazo } from '../navegadores/recursos-del-caso.mjs';

const MODULO_VERIFICAR = new URL('../../scripts/verificar.ts', import.meta.url).href;
const MODULO_PROCESOS = new URL('../ayudas/procesos-de-prueba.ts', import.meta.url).href;
const PLAZO_DEL_PASO_MS = 5000;
const TOPE_DE_LAS_MARCAS_MS = 3000;
const TOPE_DEL_CIERRE_MS = 10_000;
const CODIGO_DEL_FALLO = 1;
const DENTRO_DE_LA_LIMPIEZA_MS = 300;
const PLAZO_CORTO_MS = 500;
const PLAZO_TRAS_LA_SALIDA_MS = 1000;
const ARCHIVO_DE_PIDS = 'pids.txt';
const ARCHIVO_DE_IDENTIDADES = 'identidades.json';
const PIDS_DEL_ARBOL = 3;

interface Comportamiento {
  readonly hijoIgnoraTerm?: boolean;
  readonly pasoIgnoraTerm?: boolean;
  readonly salidaExcesiva?: boolean;
  readonly escapado?: boolean;
}

function areaDePrueba(contexto: TestContext): string {
  const area = mkdtempSync(join(tmpdir(), 'faro cortes #% '));
  contexto.after(() =>
    limpiarEnOrden([
      () => terminarLoAnotado(join(area, ARCHIVO_DE_IDENTIDADES), 'el doble del paso'),
      () => rmSync(area, { recursive: true, force: true }),
    ]),
  );
  return area;
}

function sigueEnEjecucion(pid: number): boolean {
  const estado = spawnSync('ps', ['-p', String(pid), '-o', 'stat='], { encoding: 'utf8' });
  return estado.status === 0 && !/^Z/u.test(estado.stdout.trim());
}

function leerPids(archivo: string): number[] {
  return existsSync(archivo) ? readFileSync(archivo, 'utf8').trim().split(' ').map(Number) : [];
}

async function esperarPids(archivo: string): Promise<number[]> {
  const limite = Date.now() + TOPE_DE_LAS_MARCAS_MS;
  while (!existsSync(archivo)) {
    assert.ok(Date.now() < limite, 'el doble no anota sus PID a tiempo');
    await esperar(10);
  }
  return leerPids(archivo);
}

const hijoDeOtroGrupo = (marca: string, ignora: boolean, conserva: boolean): string =>
  `spawn('/bin/sh', ['-c', ${JSON.stringify(`${ignora ? "trap '' TERM; " : ''}sleep 300 & echo $! > "$1"${conserva ? '' : '; wait'}`)}, 'sh', ${JSON.stringify(marca)}],` +
  ` { detached: true, stdio: ${conserva ? "['ignore', 'inherit', 'inherit']" : "'ignore'"} })`;

function doble(area: string, comportamiento: Comportamiento): { paso: Paso; pids: string } {
  const pids = join(area, ARCHIVO_DE_PIDS);
  const nieto = join(area, 'nieto.txt');
  const escapado = join(area, 'escapado.txt');
  const marcas = [nieto, ...(comportamiento.escapado ? [escapado] : [])];
  const codigo = [
    "import { spawn } from 'node:child_process'; import fs from 'node:fs';",
    comportamiento.pasoIgnoraTerm ? "process.on('SIGTERM', () => {});" : '',
    `const hijo = ${hijoDeOtroGrupo(nieto, comportamiento.hijoIgnoraTerm === true, false)}; hijo.unref();`,
    comportamiento.escapado ? `${hijoDeOtroGrupo(escapado, false, true)}.unref();` : '',
    `const marcas = ${JSON.stringify(marcas)};`,
    'const leidas = () => marcas.map((m) => (fs.existsSync(m) ? fs.readFileSync(m, "utf8").trim() : ""));',
    `const { escribirIdentidades } = await import(${JSON.stringify(MODULO_PROCESOS)});`,
    'const listo = () => {',
    '  const valores = leidas(); if (valores.some((v) => !v)) { setTimeout(listo, 10); return; }',
    '  const todos = [process.pid, hijo.pid, ...valores.map(Number)];',
    `  escribirIdentidades(${JSON.stringify(join(area, ARCHIVO_DE_IDENTIDADES))}, todos);`,
    `  fs.writeFileSync(${JSON.stringify(`${pids}.tmp`)}, todos.join(' '));`,
    `  fs.renameSync(${JSON.stringify(`${pids}.tmp`)}, ${JSON.stringify(pids)});`,
    comportamiento.salidaExcesiva ? "  process.stdout.write('x'.repeat(2_000_000));" : '',
    '};',
    'listo(); setInterval(() => {}, 1000);',
  ].join('\n');
  return {
    paso: { nombre: 'Caso local', comando: process.execPath, argumentos: ['--input-type=module', '--eval', codigo] },
    pids,
  };
}

function verificacionAparte(area: string, paso: Paso, plazoMs: number): ChildProcess {
  const codigo =
    `import { ejecutarPaso } from ${JSON.stringify(MODULO_VERIFICAR)};` +
    `try { await ejecutarPaso(${JSON.stringify(paso)}, ${JSON.stringify(area)}, ${plazoMs}); }` +
    'catch (error) { process.stderr.write(String(error.message)); process.exitCode = 1; }';
  return spawn(process.execPath, ['--input-type=module', '--eval', codigo], { stdio: ['ignore', 'ignore', 'pipe'] });
}

async function finDeLaVerificacion(
  verificacion: ChildProcess,
): Promise<{ codigo: unknown; senal: unknown; error: string }> {
  let error = '';
  verificacion.stderr?.setEncoding('utf8').on('data', (texto: string) => {
    error += texto;
  });
  const [codigo, senal] = await conPlazo(
    once(verificacion, 'exit'),
    PLAZO_DEL_PASO_MS + TOPE_DEL_CIERRE_MS,
    'la verificación no terminó',
  );
  return { codigo, senal, error };
}

function detenerAlFinal(contexto: TestContext, verificacion: ChildProcess): void {
  contexto.after(() => {
    if (verificacion.exitCode === null && verificacion.signalCode === null) {
      verificacion.kill('SIGKILL');
    }
  });
}

function sinVivos(pids: readonly number[]): void {
  const vivos = pids.filter(sigueEnEjecucion);
  assert.deepEqual(vivos, [], `siguen vivos: ${vivos.join(', ')}`);
}

async function falloDelPaso(promesa: Promise<string>): Promise<FalloDeComprobacion> {
  const error = await conPlazo(
    promesa.then(
      () => null,
      (fallo: unknown) => fallo,
    ),
    PLAZO_DEL_PASO_MS + TOPE_DEL_CIERRE_MS,
    'el paso no terminó',
  );
  assert.ok(error instanceof FalloDeComprobacion, String(error));
  return error;
}

test('el plazo detiene también los descendientes que el paso lanza en otro grupo, como un navegador', async (contexto) => {
  const area = areaDePrueba(contexto);
  const { paso, pids } = doble(area, {});
  const ejecucion = ejecutarPaso(paso, area, PLAZO_DEL_PASO_MS);
  const anotados = await esperarPids(pids);
  const fallo = await falloDelPaso(ejecucion);
  assert.match(fallo.message, new RegExp(`^Caso local: supera el plazo de ${PLAZO_DEL_PASO_MS} ms$`, 'mu'));
  assert.equal(fallo.codigo, undefined);
  sinVivos(anotados);
});

test('una salida excesiva detiene también los descendientes de otro grupo', async (contexto) => {
  const area = areaDePrueba(contexto);
  const { paso, pids } = doble(area, { salidaExcesiva: true });
  const ejecucion = ejecutarPaso(paso, area, PLAZO_DEL_PASO_MS);
  const anotados = await esperarPids(pids);
  const fallo = await falloDelPaso(ejecucion);
  assert.match(fallo.message, /^La salida supera el límite de la comprobación/u);
  sinVivos(anotados);
});

test('una interrupción detiene también los descendientes de otro grupo y termina con su fallo', async (contexto) => {
  const area = areaDePrueba(contexto);
  const { paso, pids } = doble(area, {});
  const verificacion = verificacionAparte(area, paso, PLAZO_DEL_PASO_MS);
  detenerAlFinal(contexto, verificacion);
  const fin = finDeLaVerificacion(verificacion);
  const anotados = await esperarPids(pids);
  verificacion.kill('SIGINT');
  const { codigo, senal, error } = await fin;
  assert.equal(senal, null);
  assert.equal(codigo, CODIGO_DEL_FALLO);
  assert.match(error, /^Comprobación interrumpida por SIGINT/u);
  sinVivos(anotados);
});

test('una segunda señal durante la limpieza no interrumpe la verificación a medias', async (contexto) => {
  const area = areaDePrueba(contexto);
  const { paso, pids } = doble(area, { hijoIgnoraTerm: true });
  const verificacion = verificacionAparte(area, paso, PLAZO_DEL_PASO_MS);
  detenerAlFinal(contexto, verificacion);
  const fin = finDeLaVerificacion(verificacion);
  const anotados = await esperarPids(pids);
  verificacion.kill('SIGINT');
  await esperar(DENTRO_DE_LA_LIMPIEZA_MS);
  verificacion.kill('SIGINT');
  const { codigo, senal, error } = await fin;
  assert.equal(senal, null, 'la segunda señal no mata la verificación');
  assert.equal(codigo, CODIGO_DEL_FALLO);
  assert.match(error, /^Comprobación interrumpida por SIGINT/u);
  sinVivos(anotados);
});

test('una interrupción después del plazo no sustituye el fallo del plazo', async (contexto) => {
  const area = areaDePrueba(contexto);
  const { paso, pids } = doble(area, { pasoIgnoraTerm: true, hijoIgnoraTerm: true });
  const verificacion = verificacionAparte(area, paso, PLAZO_CORTO_MS);
  detenerAlFinal(contexto, verificacion);
  const fin = finDeLaVerificacion(verificacion);
  const anotados = await esperarPids(pids);
  await esperar(PLAZO_CORTO_MS + DENTRO_DE_LA_LIMPIEZA_MS);
  verificacion.kill('SIGINT');
  const { codigo, senal, error } = await fin;
  assert.equal(senal, null);
  assert.equal(codigo, CODIGO_DEL_FALLO);
  assert.match(error, new RegExp(`^Caso local: supera el plazo de ${PLAZO_CORTO_MS} ms`, 'u'));
  sinVivos(anotados);
});

test('un plazo que vence durante la limpieza de una salida excesiva no sustituye su fallo', async (contexto) => {
  const area = areaDePrueba(contexto);
  const { paso, pids } = doble(area, { salidaExcesiva: true, pasoIgnoraTerm: true });
  const ejecucion = ejecutarPaso(paso, area, PLAZO_TRAS_LA_SALIDA_MS);
  const anotados = await esperarPids(pids);
  const fallo = await falloDelPaso(ejecucion);
  assert.match(fallo.message, /^La salida supera el límite de la comprobación/u);
  sinVivos(anotados);
});

test('una salida que sigue abierta tras la limpieza se cierra y se informa sin cambiar la primera línea', async (contexto) => {
  const area = areaDePrueba(contexto);
  const { paso, pids } = doble(area, { escapado: true });
  const ejecucion = ejecutarPaso(paso, area, PLAZO_CORTO_MS);
  const anotados = await esperarPids(pids);
  const fallo = await falloDelPaso(ejecucion);
  const [primera, ...resto] = fallo.message.split('\n');
  assert.equal(primera, `Caso local: supera el plazo de ${PLAZO_CORTO_MS} ms`);
  assert.ok(
    resto.some((linea) => linea.includes('la salida del paso sigue abierta tras la limpieza')),
    fallo.message,
  );
  sinVivos(anotados.slice(0, PIDS_DEL_ARBOL));
});
