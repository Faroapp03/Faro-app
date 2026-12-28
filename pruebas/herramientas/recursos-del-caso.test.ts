import assert from 'node:assert/strict';
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { detenerArbol } from '../../scripts/detener-arbol.ts';
import { limpiarEnOrden, terminarLoAnotado } from '../ayudas/procesos-de-prueba.ts';
import { conPlazo } from '../navegadores/recursos-del-caso.mjs';

const CASO_COLGADO = fileURLToPath(new URL('../fixtures/recursos-del-caso/caso-colgado.mjs', import.meta.url));
const CASOS_DE_CIERRE = fileURLToPath(new URL('../fixtures/recursos-del-caso/casos-de-cierre.mjs', import.meta.url));
const MODULO_RECURSOS = new URL('../navegadores/recursos-del-caso.mjs', import.meta.url).href;
const PLAZO_SIN_PS_MS = 10_000;
const PID_INEXISTENTE = 2_147_483_000;
const PLAZO_DEL_ARCHIVO_MS = 15_000;
const CODIGO_DE_UN_CASO_FALLIDO = 1;
const PROCESOS_DEL_NAVEGADOR_DOBLE = 3;

async function detenerElArchivo(archivo: ChildProcess): Promise<void> {
  if (archivo.pid === undefined) {
    return;
  }
  const problemas = await detenerArbol(archivo.pid, {
    raizTerminada: () => archivo.exitCode !== null || archivo.signalCode !== null,
  });
  assert.deepEqual(problemas, [], 'la limpieza del archivo de pruebas');
}

function sigueVivo(pid: number): boolean {
  const estado = spawnSync('ps', ['-p', String(pid), '-o', 'stat='], { encoding: 'utf8' });
  return estado.status === 0 && !/^Z/u.test(estado.stdout.trim());
}

async function aceptaConexiones(puerto: number): Promise<boolean> {
  const socket = connect(puerto, '127.0.0.1');
  try {
    await once(socket, 'connect');
    return true;
  } catch {
    return false;
  } finally {
    socket.destroy();
  }
}

test('un caso que vence cierra su servidor, su proceso y su carpeta, y su archivo de pruebas termina', async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'faro recursos del caso '));
  const registro = join(base, 'registro.json');
  const entorno = Object.fromEntries(Object.entries(process.env).filter(([nombre]) => nombre !== 'NODE_TEST_CONTEXT'));
  const archivo = spawn(process.execPath, ['--test', CASO_COLGADO], {
    env: { ...entorno, FARO_BASE: base, FARO_REGISTRO: registro },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let salida = '';
  archivo.stdout.setEncoding('utf8').on('data', (texto: string) => {
    salida += texto;
  });
  archivo.stderr.setEncoding('utf8').on('data', (texto: string) => {
    salida += texto;
  });
  t.after(() =>
    limpiarEnOrden([
      () => detenerElArchivo(archivo),
      () => terminarLoAnotado(`${registro}.procesos`, 'el caso colgado'),
      () => rmSync(base, { recursive: true, force: true }),
    ]),
  );
  const [codigo] = await conPlazo(once(archivo, 'exit'), PLAZO_DEL_ARCHIVO_MS, 'el archivo de pruebas no terminó');
  assert.equal(codigo, CODIGO_DE_UN_CASO_FALLIDO, salida);
  assert.match(salida, /test timed out after 500ms/u);
  assert.doesNotMatch(salida, /La limpieza del caso no se completó/u);
  const { carpeta, puerto, pid } = JSON.parse(readFileSync(registro, 'utf8')) as {
    carpeta: string;
    puerto: number;
    pid: number;
  };
  assert.equal(existsSync(carpeta), false, 'la carpeta del caso se retira');
  assert.equal(await aceptaConexiones(puerto), false, 'el servidor del caso deja de escuchar');
  assert.equal(sigueVivo(pid), false, 'el proceso del caso termina');
});

async function ejecutarArchivo(
  t: TestContext,
  archivo: string,
  identidades: readonly string[],
): Promise<{ codigo: unknown; salida: string; registro: string[] }> {
  const base = mkdtempSync(join(tmpdir(), 'faro recursos del caso '));
  const registro = join(base, 'registro.txt');
  const entorno = Object.fromEntries(Object.entries(process.env).filter(([nombre]) => nombre !== 'NODE_TEST_CONTEXT'));
  const hijo = spawn(process.execPath, ['--test', archivo], {
    env: { ...entorno, FARO_REGISTRO: registro },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let salida = '';
  hijo.stdout.setEncoding('utf8').on('data', (texto: string) => {
    salida += texto;
  });
  hijo.stderr.setEncoding('utf8').on('data', (texto: string) => {
    salida += texto;
  });
  t.after(() =>
    limpiarEnOrden([
      () => detenerElArchivo(hijo),
      ...identidades.map((sufijo) => () => terminarLoAnotado(`${registro}${sufijo}`, `el doble ${sufijo}`)),
      () => rmSync(base, { recursive: true, force: true }),
    ]),
  );
  const [codigo] = await conPlazo(once(hijo, 'exit'), PLAZO_DEL_ARCHIVO_MS, 'el archivo de casos no terminó');
  const lineas = existsSync(registro) ? readFileSync(registro, 'utf8').trim().split('\n') : [];
  return { codigo, salida, registro: lineas };
}

test('los cierres de recursosDelCaso: tarde, vencido y forzado, una sola vez, en curso y con su proceso terminado', async (t) => {
  const { codigo, salida, registro } = await ejecutarArchivo(t, CASOS_DE_CIERRE, ['.forzado']);
  assert.equal(codigo, CODIGO_DE_UN_CASO_FALLIDO, salida);
  assert.ok(registro.includes('tarde: cerrado'), registro.join('\n'));
  assert.match(
    salida,
    /La limpieza del caso no se completó: el recurso atascado no se cerró \(plazo de 200 ms\); se ha forzado su cierre/u,
  );
  const vence = registro.filter((linea) => linea.startsWith('vence: '));
  assert.deepEqual(vence, ['vence: forzado', 'vence: carpeta retirada']);
  assert.deepEqual(
    registro.filter((linea) => linea.startsWith('una vez: ')),
    ['una vez: cerrado'],
  );
  assert.match(salida, /✔ una vez: cerrar y después el after no cierran dos veces/u);
  const forzados = (registro.find((linea) => linea.startsWith('forzado: pids '))?.slice('forzado: pids '.length) ?? '')
    .split(' ')
    .map(Number);
  assert.equal(forzados.length, PROCESOS_DEL_NAVEGADOR_DOBLE, registro.join('\n'));
  assert.match(salida, /el navegador doble no se cerró \(plazo de 200 ms\); se ha forzado su cierre/u);
  assert.deepEqual(forzados.filter(sigueVivo), [], 'los procesos del navegador doble terminan');
  assert.deepEqual(
    registro.filter((linea) => linea.startsWith('en curso: ')),
    ['en curso: cierre empieza', 'en curso: cierre termina', 'en curso: carpeta retirada'],
  );
});

function forzarSinPs(procesos: readonly object[]): string {
  const codigo =
    `import { forzarProcesos } from ${JSON.stringify(MODULO_RECURSOS)};` +
    `try { await forzarProcesos(${JSON.stringify(procesos)}); process.stdout.write('sin fallo'); }` +
    'catch (error) { process.stdout.write(String(error.message)); }';
  const ejecucion = spawnSync(process.execPath, ['--input-type=module', '--eval', codigo], {
    env: { PATH: '' },
    encoding: 'utf8',
    timeout: PLAZO_SIN_PS_MS,
  });
  assert.equal(ejecucion.status, 0, ejecucion.stderr);
  return ejecucion.stdout;
}

test('si ps falla, forzarProcesos no señala nada y dice de qué proceso no pudo comprobar la identidad', () => {
  const visto = { pid: PID_INEXISTENTE, ppid: 1, inicio: 'Mon Nov  2 10:00:00 2026', terminado: false };
  const comprobacion = `no se pudo comprobar si el proceso ${PID_INEXISTENTE} sigue siendo el mismo`;
  const lider = forzarSinPs([{ ...visto, pgid: PID_INEXISTENTE }]);
  assert.ok(
    lider.includes(
      `no se sabe si el proceso principal del paso sigue sin recoger, así que no se señala: ${comprobacion}`,
    ),
    lider,
  );
  const suelto = forzarSinPs([{ ...visto, pgid: 1 }]);
  assert.ok(suelto.startsWith(comprobacion), suelto);
});
