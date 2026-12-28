import { strict as assert } from 'node:assert';
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, chromium, type Page } from 'playwright-core';
import type { EntregaCatalogo } from '../../src/catalogo-cursos/contrato.ts';
import { webConstruida } from '../ayudas/web-construida.ts';
import { cerrarSinSustituir, lanzarConPlazo, recursosDelCaso } from '../navegadores/recursos-del-caso.mjs';
import { palabraDelTitulo } from './humo-busqueda.ts';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const SERVIDOR = 'herramientas/servidor/servidor-local.ts';
const ANFITRION = '127.0.0.1';
const PUERTO_BASE = 41_000;
const PUERTOS = 1000;
const PUERTO = PUERTO_BASE + (process.pid % PUERTOS);
const ORIGEN = `http://${ANFITRION}:${PUERTO}`;
const LISTO = `Faro en ${ORIGEN}`;
const PLAZO_ARRANQUE_MS = 60_000;
const PLAZO_PINTADO_MS = 30_000;
const POR_PAGINA = 5;

function catalogoPublicado(): EntregaCatalogo {
  const carpeta = join(webConstruida(), 'datos/catalogo-cursos');
  const [archivo, ...otros] = readdirSync(carpeta).filter((nombre) => nombre.endsWith('.json'));
  assert.ok(archivo && otros.length === 0, 'La web construida publica un único catálogo de Cursos');
  return JSON.parse(readFileSync(join(carpeta, archivo), 'utf8')) as EntregaCatalogo;
}

function vigentes(catalogo: EntregaCatalogo, ahora: number): number {
  return catalogo.ofertas.filter((o) => o.cierra_el === null || ahora < Date.parse(o.cierra_el)).length;
}

async function arrancarServidor(registro: string): Promise<ChildProcess> {
  const servidor = spawn(process.execPath, [SERVIDOR], {
    cwd: RAIZ,
    env: { ...process.env, FARO_PUERTO: String(PUERTO), FARO_REGISTRO_DE_PRUEBA: registro },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let escrito = '';
  await new Promise<void>((listo, fallo) => {
    const plazo = setTimeout(
      () => fallo(new Error(`El servidor local no arrancó a tiempo: ${escrito}`)),
      PLAZO_ARRANQUE_MS,
    );
    const leer = (trozo: Buffer) => {
      escrito += trozo.toString('utf8');
      if (escrito.includes(LISTO)) {
        clearTimeout(plazo);
        listo();
      }
    };
    servidor.stdout?.on('data', leer);
    servidor.stderr?.on('data', leer);
    servidor.once('exit', (codigo) => {
      clearTimeout(plazo);
      fallo(new Error(`El servidor local terminó con código ${codigo}: ${escrito}`));
    });
  });
  return servidor;
}

async function pararServidor(servidor: ChildProcess): Promise<void> {
  if (servidor.exitCode !== null) {
    return;
  }
  await new Promise<void>((terminado) => {
    servidor.once('exit', () => terminado());
    servidor.kill('SIGTERM');
  });
}

async function soloElServidorLocal(contexto: BrowserContext): Promise<void> {
  await contexto.route('**/*', (ruta) =>
    new URL(ruta.request().url()).origin === ORIGEN ? ruta.continue() : ruta.abort('blockedbyclient'),
  );
}

async function abrir(contexto: BrowserContext, ruta: string): Promise<{ pagina: Page; errores: string[] }> {
  const pagina = await contexto.newPage();
  const errores: string[] = [];
  pagina.on('console', (mensaje) => {
    if (mensaje.type() === 'error') {
      errores.push(`${ruta}: ${mensaje.text()}`);
    }
  });
  pagina.on('pageerror', (error) => errores.push(`${ruta}: ${error.message}`));
  await pagina.goto(`${ORIGEN}${ruta}`, { waitUntil: 'load' });
  return { pagina, errores };
}

function numeros(texto: string): number[] {
  return [...texto.replace(/[.\s](?=\d{3}\b)/gu, '').matchAll(/\d+/gu)].map(([n]) => Number(n));
}

async function conChromium(t: TestContext, uso: (contexto: BrowserContext) => Promise<void>): Promise<void> {
  const registro = mkdtempSync(join(tmpdir(), 'faro-registro-humo-'));
  const servidor = await arrancarServidor(registro).catch((error: unknown) => {
    rmSync(registro, { recursive: true, force: true });
    throw error;
  });
  try {
    const recursos = recursosDelCaso(t);
    const navegador = await lanzarConPlazo(chromium, { headless: true }, t.name, { recursos });
    try {
      const contexto = await navegador.newContext({
        serviceWorkers: 'block',
        locale: 'es-ES',
        reducedMotion: 'reduce',
      });
      await soloElServidorLocal(contexto);
      await uso(contexto);
    } finally {
      await cerrarSinSustituir(() => recursos.cerrar(navegador), 'el navegador no se cerró');
    }
  } finally {
    await pararServidor(servidor);
    rmSync(registro, { recursive: true, force: true });
  }
}

test('Chromium: Cursos pinta los cursos vigentes del catálogo, la búsqueda filtra y no hay errores', async (t) => {
  const catalogo = catalogoPublicado();
  await conChromium(t, async (contexto) => {
    const antes = vigentes(catalogo, Date.now());
    const { pagina, errores } = await abrir(contexto, '/cursos.html');
    await pagina.waitForFunction(
      () => /\d/u.test(document.querySelector('[data-recuento]')?.textContent ?? ''),
      undefined,
      { timeout: PLAZO_PINTADO_MS },
    );
    const despues = vigentes(catalogo, Date.now());
    const [total] = numeros((await pagina.textContent('[data-recuento]')) ?? '');
    assert.ok(total === antes || total === despues, `Cursos dice ${total} y el catálogo tiene ${antes} vigentes`);
    assert.ok(antes > 0, 'El catálogo publicado tiene cursos vigentes');
    const tarjetas = pagina.locator('[data-lista] > li');
    assert.equal(await tarjetas.count(), Math.min(POR_PAGINA, antes), 'La primera página de tarjetas');
    const primera = (await tarjetas.first().locator('.cursos-titulo-publicado').innerText()).trim();
    assert.ok(primera.length > 0, 'La primera tarjeta tiene texto');
    const palabra = palabraDelTitulo(primera);
    await pagina.fill('#cursos-consulta', palabra);
    await pagina.waitForFunction(
      (n) => (document.querySelector('[data-recuento]')?.textContent?.match(/\d+/gu) ?? []).length === n,
      2,
      { timeout: PLAZO_PINTADO_MS },
    );
    const [vistas = 0, deTotal] = numeros((await pagina.textContent('[data-recuento]')) ?? '');
    assert.ok(
      vistas >= 1 && vistas <= antes && deTotal === total,
      `La búsqueda «${palabra}» da ${vistas} de ${deTotal}`,
    );
    assert.deepEqual(errores, [], 'Cursos sin errores de consola ni excepciones');
  });
});

test('Chromium: el informe de ejemplo se abre con sus datos y sin errores', async (t) => {
  await conChromium(t, async (contexto) => {
    const { pagina, errores } = await abrir(contexto, '/informe-ejemplo.html');
    await pagina.waitForLoadState('networkidle');
    const texto = ((await pagina.textContent('main')) ?? '').trim();
    assert.ok(texto.length > 0, 'El informe de ejemplo tiene contenido');
    assert.deepEqual(errores, [], 'El informe de ejemplo sin errores de consola ni excepciones');
  });
});
