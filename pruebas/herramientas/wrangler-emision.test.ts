import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const CLI = fileURLToPath(new URL('../../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const PERFIL = fileURLToPath(new URL('../../herramientas/red/identidad-wrangler.cjs', import.meta.url));
const SIN_RED = new URL('../ayudas/sin-red.ts', import.meta.url).href;
const LONGITUD_CUENTA = 32;
const CUENTA = 'a'.repeat(LONGITUD_CUENTA);
const SERVICIO = 'ensayo-local';
const PREFIJO = `/client/v4/accounts/${CUENTA}/workers`;
const RUTA = `${PREFIJO}/scripts/${SERVICIO}/versions`;
const CORRECTO = 200;
const REDIRECCION = 307;
const ERROR = 503;
const PROHIBIDO = 403;
const NO_ENCONTRADO = 404;
const PLAZO = 30_000;
const DIAS = 3;

function leerServicio(ruta: string, origen: string, devolver: (estado: number, resultado: unknown) => void) {
  if (ruta === `${PREFIJO}/services/${SERVICIO}`) {
    devolver(CORRECTO, {
      default_environment: {
        environment: 'production',
        script: { tag: 'ejemplo', tags: [], last_deployed_from: origen },
      },
    });
  } else if (ruta === `${PREFIJO}/domains/records` || ruta.endsWith('/routes')) {
    devolver(PROHIBIDO, null);
  } else if (ruta.endsWith('/bindings')) {
    devolver(CORRECTO, []);
  } else if (ruta.endsWith('/subdomain')) {
    devolver(CORRECTO, { enabled: false });
  } else if (ruta.endsWith('/environments/production')) {
    devolver(CORRECTO, { script: { tag: 'ejemplo', tags: [] } });
  } else if (ruta.endsWith('/schedules')) {
    devolver(CORRECTO, { schedules: [] });
  } else if (ruta === `${PREFIJO}/scripts/${SERVICIO}/settings`) {
    devolver(CORRECTO, { bindings: [], tags: [] });
  } else {
    devolver(NO_ENCONTRADO, null);
  }
}

// Simulación del historial. El proveedor decide qué guarda en last_deployed_from.
function origenRegistrado(agente = '') {
  return agente.startsWith('wrangler/') ? 'wrangler' : 'dash';
}

function simular(respuesta: number, inicial = 'wrangler') {
  const escrituras: string[] = [];
  let origen = inicial;
  const servidor = createServer((req, res) => {
    assert.equal(req.headers['user-agent'], 'wrangler/4.151.1');
    assert.ok(!Object.keys(req.headers).some((nombre) => nombre.startsWith('sec-ch-ua')));
    const ruta = req.url?.split('?')[0] ?? '';
    const devolver = (estado: number, result: unknown) => {
      res.writeHead(estado, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: estado === CORRECTO,
          result,
          errors: estado === CORRECTO ? [] : [{ code: 10000, message: 'simulado' }],
          messages: [],
        }),
      );
    };
    req.on('end', () => {
      if (req.method === 'GET') {
        leerServicio(ruta, origen, devolver);
        return;
      }
      escrituras.push(`${req.method} ${ruta}`);
      origen = origenRegistrado(req.headers['user-agent']);
      if (escrituras.length === 1 && respuesta === REDIRECCION) {
        res.writeHead(REDIRECCION, { Location: RUTA });
        res.end();
        return;
      }
      devolver(escrituras.length === 1 ? respuesta : CORRECTO, {
        id: '11111111-1111-4111-8111-111111111111',
        startup_time_ms: 1,
        metadata: { has_preview: false },
      });
    });
    req.resume();
  });
  return { servidor, escrituras };
}

function prepararScript(dir: string) {
  writeFileSync(join(dir, 'worker.mjs'), "export default {fetch(){return new Response('prueba')}};");
  const archivo = join(dir, 'wrangler.json');
  writeFileSync(
    archivo,
    JSON.stringify({
      name: SERVICIO,
      account_id: CUENTA,
      compatibility_date: '2026-01-01',
      main: 'worker.mjs',
      send_metrics: false,
    }),
  );
  return archivo;
}

function subir(dir: string, archivo: string, puerto: number) {
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    TMPDIR: dir,
    CI: 'true',
    WRANGLER_SEND_METRICS: 'false',
    WRANGLER_LOG_PATH: join(dir, 'wrangler.log'),
    CLOUDFLARE_API_TOKEN: 'simulado',
    CLOUDFLARE_ACCOUNT_ID: CUENTA,
    CLOUDFLARE_API_BASE_URL: `http://127.0.0.1:${puerto}/client/v4`,
  };
  return promisify(execFile)(
    process.execPath,
    [
      '--import',
      SIN_RED,
      '--require',
      PERFIL,
      CLI,
      'versions',
      'upload',
      '--no-bundle',
      '--keep-vars',
      '--config',
      archivo,
    ],
    { cwd: dir, env, timeout: PLAZO },
  );
}

for (const respuesta of [CORRECTO, ERROR, REDIRECCION]) {
  test(`un solo POST de versión con el Wrangler instalado y respuesta local ${respuesta}`, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'orden-local-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const archivo = prepararScript(dir);
    const { servidor, escrituras } = simular(respuesta);
    servidor.listen(0, '127.0.0.1');
    await once(servidor, 'listening');
    t.after(() => {
      servidor.close();
      servidor.closeAllConnections();
    });
    const local = servidor.address();
    assert.ok(local && typeof local === 'object');
    const orden = subir(dir, archivo, local.port);
    if (respuesta === CORRECTO) {
      await orden;
    } else {
      await assert.rejects(orden, { code: 1 });
    }
    assert.deepEqual(escrituras, [`POST ${RUTA}`]);
  });
}

async function ciclos(t: test.TestContext, inicial: string, veces: number) {
  const dir = mkdtempSync(join(tmpdir(), 'orden-local-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const archivo = prepararScript(dir);
  const { servidor, escrituras } = simular(CORRECTO, inicial);
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  t.after(() => {
    servidor.close();
    servidor.closeAllConnections();
  });
  const local = servidor.address();
  assert.ok(local && typeof local === 'object');
  if (inicial === 'dash') {
    await assert.rejects(subir(dir, archivo, local.port), (error: { stderr?: string }) =>
      /Unable to fetch bindings, routes, or services metadata from the dashboard/.test(error.stderr ?? ''),
    );
  } else {
    for (let i = 0; i < veces; i++) {
      await subir(dir, archivo, local.port);
    }
  }
  return escrituras;
}

test('una clave sin lectura de rutas ni dominios sube tres veces seguidas', async (t) => {
  assert.deepEqual(await ciclos(t, 'wrangler', DIAS), Array(DIAS).fill(`POST ${RUTA}`));
});

test('si la última publicación consta como hecha en el panel, la clave limitada no sube', async (t) => {
  assert.deepEqual(await ciclos(t, 'dash', 1), []);
});
