import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright-core';
import { entornoParaLanzar } from '../../scripts/entorno-firefox.ts';
import { politicaSeccionesInicial, VERSION_SECCIONES_PUBLICAS } from '../../src/administracion/secciones-web.js';
import { responderAccesoPortal } from '../../src/plataforma/cloudflare/acceso-portal.ts';
import { paginaAcceso } from '../../src/plataforma/cloudflare/acceso-web-pagina.ts';
import { cerrarServidor, cerrarSinSustituir, lanzarConPlazo, recursosDelCaso } from './recursos-del-caso.mjs';

const CODIGO = 'PART-0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV';
const CLAVE = 'clave-general-sintetica';
const FIRMA = 'firma-sintetica-independiente-de-mas-de-32-bytes';
const LIMITE = 'limite-sintetico-independiente-de-mas-de-32-bytes';
const NAVEGADORES = [chromium, firefox, webkit];
const WEB = fileURLToPath(new URL('../../.web-local/web/', import.meta.url));
const ESTADO_SIN_ARRANCAR = /id="activacion-estado"[^>]*>([^<]*)</u
  .exec(readFileSync(join(WEB, 'activar-acceso.html'), 'utf8'))?.[1]
  ?.trim();
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};
const SECCIONES = JSON.stringify({
  version: VERSION_SECCIONES_PUBLICAS,
  autoridad: '11111111-1111-4111-8111-111111111111',
  revision: 0,
  secciones: { ...politicaSeccionesInicial(), encuesta: true },
});
const LONGITUD_SECRETO_SOCIO = 43;
const RUTAS_EN_EL_DIAGNOSTICO = 5;
const PLAZO_MS = 20_000;
const SOCIO = `11111111-1111-4111-8111-111111111111.${'A'.repeat(LONGITUD_SECRETO_SOCIO)}`;
function certificados(carpeta) {
  const clave = join(carpeta, 'clave.pem');
  const certificado = join(carpeta, 'certificado.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      clave,
      '-out',
      certificado,
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
    ],
    { stdio: 'ignore' },
  );
  return { key: readFileSync(clave), cert: readFileSync(certificado) };
}

async function delegar(peticion) {
  const ruta = new URL(peticion.url).pathname;
  if (ruta === '/secciones-v3.json') {
    return new Response(SECCIONES, { headers: { 'content-type': TIPOS['.json'], 'cache-control': 'no-store' } });
  }
  if (ruta === '/encuesta/estado-abierta' && peticion.method === 'GET') {
    return Response.json({ disponible: true }, { headers: { 'cache-control': 'no-store' } });
  }
  if (['/encuesta/responder', '/encuesta/responder-abierta'].includes(ruta) && peticion.method === 'POST') {
    assert.deepEqual(
      [...peticion.headers.keys()].filter((nombre) => !['content-length', 'content-type'].includes(nombre)),
      [],
    );
    return Response.json({ estado: 'registrada' }, { headers: { 'cache-control': 'no-store' } });
  }
  const archivo = normalize(join(WEB, ruta));
  if (!archivo.startsWith(WEB)) {
    return new Response(null, { status: 404 });
  }
  try {
    return new Response(readFileSync(archivo), {
      headers: { 'content-type': TIPOS[extname(archivo)] ?? 'application/octet-stream' },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function servidorDePrueba(carpeta, registro) {
  const sesiones = new Set();
  const servidor = createServer(certificados(carpeta), async (entrada, salida) => {
    const pedazos = [];
    for await (const pedazo of entrada) {
      pedazos.push(pedazo);
    }
    const cuerpo = Buffer.concat(pedazos);
    if (entrada.method === 'POST' && entrada.url?.startsWith('/encuesta/responder')) {
      assert.equal(entrada.headers.cookie, undefined);
      assert.equal(entrada.headers.authorization, undefined);
      assert.equal(entrada.headers.referer, undefined);
      assert.ok(entrada.headers['x-faro-encuesta']);
    }
    registro.push(
      `${entrada.url ?? ''} ${Object.values(entrada.headers).flat().join(' ')} ${cuerpo.toString('latin1')}`,
    );
    const peticion = new Request(`https://127.0.0.1:${servidor.address().port}${entrada.url}`, {
      method: entrada.method,
      headers: { ...entrada.headers, 'cf-connecting-ip': '192.0.2.1' },
      ...(cuerpo.length ? { body: cuerpo } : {}),
    });
    const respuesta = await responderAccesoPortal(peticion, {
      clave: CLAVE,
      firma: FIRMA,
      claveLimite: LIMITE,
      paginaAcceso,
      registrarSesion: async (huella) => void sesiones.add(huella),
      sesionActiva: async (huella) => sesiones.has(huella),
      revocarSesion: async (huella) => void sesiones.delete(huella),
      sesionesDisponibles: async () => true,
      consumirIntento: async () => true,
      delegar,
    });
    salida.writeHead(respuesta.status, Object.fromEntries(respuesta.headers));
    salida.end(Buffer.from(await respuesta.arrayBuffer()));
  });
  return servidor;
}

const RESPUESTAS = [
  ['informe', 'visto'],
  ['ocupacion', 'si'],
  ['comprension', '4'],
  ['confianza', '4'],
  ['formacion', '5'],
  ['inscripcion', 'pronto'],
  ['facilidad', '4'],
  ['dificultad', 'nada'],
  ['acompanamiento', 'por_mi_cuenta'],
  ['recomendacion', 'si'],
];

async function responderYOlvidar(contexto, pagina, origen, registro) {
  await pagina.goto(`${origen}/inicio.html`);
  const enlace = pagina.locator('footer nav a.pie-encuesta');
  await enlace.waitFor({ timeout: PLAZO_MS });
  const [encuesta] = await Promise.all([contexto.waitForEvent('page'), enlace.click()]);
  const antes = registro.length;
  await encuesta.locator('#encuesta-empezar').click({ timeout: PLAZO_MS });
  assert.equal(await encuesta.locator('#encuesta-paso-codigo').isVisible(), false);
  const formulario = encuesta.locator('#encuesta-participante');
  for (const [nombre, valor] of RESPUESTAS) {
    const visible = formulario.locator('fieldset:visible');
    assert.equal(await visible.count(), 1);
    assert.equal(await visible.getAttribute('data-pregunta'), nombre);
    assert.equal(await formulario.locator('.encuesta-siguiente').isDisabled(), true);
    await visible.locator(`input[value="${valor}"]`).check();
    await formulario.locator('.encuesta-siguiente').click();
  }
  await encuesta.locator('#encuesta-gracias').waitFor({ state: 'visible', timeout: PLAZO_MS });
  const envios = registro.slice(antes).filter((linea) => linea.startsWith('/encuesta/responder'));
  assert.ok(
    envios.some((linea) => linea.includes(CODIGO)),
    'El código no viajó en el envío de la encuesta',
  );
  await pagina.waitForFunction(() => sessionStorage.getItem('faro-invitacion') === null, undefined, {
    timeout: PLAZO_MS,
  });
  assert.equal(await enlace.count(), 0, 'El enlace del pie sigue en la pestaña del recorrido');
  await encuesta.close();
}

async function probarActivacionPegada(pagina, origen, registro) {
  await pagina.goto(`${origen}/activar-acceso.html`);
  await pagina.waitForFunction(
    (sinArrancar) => document.querySelector('#activacion-estado')?.textContent?.trim() !== sinArrancar,
    ESTADO_SIN_ARRANCAR,
    { timeout: PLAZO_MS },
  );
  const antes = registro.length;
  await Promise.all([
    pagina.waitForResponse((respuesta) => new URL(respuesta.url()).pathname === '/api/socios/v1/invitacion/consultar', {
      timeout: PLAZO_MS,
    }),
    pagina.evaluate((socio) => {
      location.hash = `#invitacion=${socio}`;
    }, SOCIO),
  ]);
  await pagina.waitForFunction(() => location.hash === '', undefined, { timeout: PLAZO_MS });
  const consultas = registro.slice(antes).filter((linea) => linea.includes('/invitacion/consultar'));
  assert.ok(
    consultas.some((linea) => linea.includes(SOCIO)),
    'La activación no recibió su invitación',
  );
  assert.equal(await pagina.evaluate(() => sessionStorage.getItem('faro-invitacion')), CODIGO);
}

async function entrar(pagina, destino) {
  await pagina.goto(destino);
  await pagina.locator('#campo-usuario').fill('Faro');
  await pagina.locator('#continuar').click();
  await pagina.locator('#campo-clave').fill(CLAVE);
  await Promise.all([
    pagina.waitForURL(/\/(inicio|encuesta)\.html/u, { timeout: PLAZO_MS, waitUntil: 'commit' }),
    pagina.locator('#entrar').click(),
  ]);
}

async function probarEn(navegador, origen, registro) {
  const contexto = await navegador.newContext({ ignoreHTTPSErrors: true, locale: 'es-ES', serviceWorkers: 'block' });
  try {
    const pagina = await contexto.newPage();
    const desde = registro.length;
    await entrar(pagina, `${origen}/inicio.html#invitacion=${CODIGO}`).catch((error) => {
      throw new Error(
        `No volvió a inicio.html (${pagina.url()}); últimas rutas: ${registro.slice(-RUTAS_EN_EL_DIAGNOSTICO).map((l) => l.split(' ')[0])}`,
        {
          cause: error,
        },
      );
    });
    const enlace = pagina.locator('footer nav a.pie-encuesta');
    await enlace.waitFor({ timeout: PLAZO_MS });
    assert.equal(new URL(pagina.url()).hash, '', 'La invitación sigue en la dirección');
    assert.equal(await pagina.evaluate(() => sessionStorage.getItem('faro-invitacion')), CODIGO);
    assert.equal(await pagina.evaluate(() => localStorage.getItem('faro-invitacion')), null);
    assert.match((await enlace.getAttribute('href')) ?? '', /^encuesta\.html#codigo=PART-/u);
    assert.equal(await enlace.getAttribute('target'), '_blank');
    assert.match((await enlace.getAttribute('aria-label')) ?? '', /otra pestaña/u);
    assert.ok(
      registro.slice(desde).every((linea) => !linea.includes(CODIGO) && !linea.includes('invitacion=')),
      'El código llegó al servidor',
    );
    await probarActivacionPegada(pagina, origen, registro);
    await responderYOlvidar(contexto, pagina, origen, registro);
  } finally {
    await contexto.close();
  }
}

test('la invitación pasa la contraseña del portal y queda solo en la pestaña, en los tres navegadores', async (t) => {
  const recursos = recursosDelCaso(t);
  const carpeta = await recursos.abrir(
    'la carpeta de los certificados',
    () => mkdtempSync(join(tmpdir(), 'faro-invitacion-')),
    (ruta) => rmSync(ruta, { recursive: true, force: true }),
  );
  const registro = [];
  try {
    const servidor = await recursos.abrir(
      'el servidor de ensayo',
      () => servidorDePrueba(carpeta, registro),
      cerrarServidor,
    );
    try {
      await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
      const origen = `https://127.0.0.1:${servidor.address().port}`;
      for (const tipo of NAVEGADORES) {
        const navegador = await lanzarConPlazo(tipo, { headless: true, env: entornoParaLanzar() }, t.name, {
          recursos,
        });
        try {
          await probarEn(navegador, origen, registro);
        } finally {
          await cerrarSinSustituir(() => recursos.cerrar(navegador), `el navegador ${tipo.name()} no se cerró`);
        }
      }
    } finally {
      await cerrarSinSustituir(() => recursos.cerrar(servidor), 'el servidor de ensayo no se cerró');
    }
  } finally {
    await cerrarSinSustituir(() => recursos.cerrar(carpeta), 'la carpeta de los certificados no se retiró');
  }
});

const ANCHO_MOVIL = 390;
const ANCHO_ESCRITORIO = 1280;
const RESPUESTAS_SIN_INFORME = [
  ['informe', 'sin_ver'],
  ...RESPUESTAS.filter(([pregunta]) =>
    ['facilidad', 'dificultad', 'acompanamiento', 'recomendacion'].includes(pregunta),
  ),
];

async function contestarAbierta(pagina) {
  await pagina.locator('#encuesta-empezar').click({ timeout: PLAZO_MS });
  const formulario = pagina.locator('#encuesta-participante');
  for (const [pregunta, valor] of RESPUESTAS_SIN_INFORME) {
    const visible = formulario.locator('fieldset:visible');
    assert.equal(await visible.getAttribute('data-pregunta'), pregunta);
    await visible.locator(`input[value="${valor}"]`).check();
    if (pregunta !== 'recomendacion') {
      await formulario.locator('.encuesta-siguiente').click();
    }
  }
  return formulario.locator('.encuesta-siguiente');
}

async function enviarAbierta(contexto, pagina, ruta, dosPestanas) {
  const enviar = await contestarAbierta(pagina);
  if (dosPestanas) {
    const otra = await contexto.newPage();
    await otra.goto(ruta);
    const enviarOtra = await contestarAbierta(otra);
    await Promise.all([enviar.click(), enviarOtra.click()]);
    await otra.locator('#encuesta-gracias').waitFor();
  } else {
    await enviar.click();
  }
}

async function comprobarPortadaAbierta(pagina, idioma, tema) {
  await pagina.waitForFunction((esperado) => document.documentElement.lang === esperado, idioma, { timeout: PLAZO_MS });
  await pagina.locator('#encuesta-empezar').waitFor({ timeout: PLAZO_MS });
  const titulo = idioma === 'ca' ? 'T’ha estat útil Faro?' : '¿Te ha servido Faro?';
  await pagina.getByRole('heading', { name: titulo, exact: true }).waitFor({ timeout: PLAZO_MS });
  const salir = pagina.getByRole('link', { name: idioma === 'es' ? 'Ir al inicio' : 'Ves a l’inici', exact: true });
  assert.equal(await salir.getAttribute('href'), 'inicio.html');
  assert.equal(await pagina.locator('html').getAttribute('data-tema'), tema);
  assert.equal(await pagina.locator('#encuesta-paso-codigo').isVisible(), false);
  const invitacion = pagina.locator('#encuesta-enlace-codigo');
  const enlace = invitacion.getByRole('link', {
    name: idioma === 'es' ? 'Usa tu código' : 'Fes servir el teu codi',
    exact: true,
  });
  assert.equal(await enlace.getAttribute('href'), 'encuesta.html');
  assert.equal(
    await invitacion.locator('[data-texto="encuesta.invitacion"]').textContent(),
    idioma === 'es' ? '¿Eres invitado al piloto?' : 'Ets convidat al pilot?',
  );
  assert.ok(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

async function comprobarEntradaConCodigo(pagina, idioma) {
  const nota = pagina.locator('#encuesta-portada a[href="informacion-y-creditos.html#t-datos"]');
  assert.equal(await nota.count(), 0);
  await pagina.locator('#encuesta-enlace-codigo a').click();
  await pagina.getByRole('button', { name: 'Continuar', exact: true }).waitFor();
  assert.equal(await nota.count(), 0);
  await pagina.getByRole('button', { name: idioma === 'es' ? 'Volver' : 'Tornar', exact: true }).click();
}

async function probarAbierta(navegador, origen, { idioma, tema, ancho }) {
  const contexto = await navegador.newContext({
    ignoreHTTPSErrors: true,
    locale: idioma === 'ca' ? 'ca-ES' : 'es-ES',
    serviceWorkers: 'block',
    viewport: { width: ancho, height: 900 },
  });
  try {
    await contexto.addInitScript(
      ({ idioma, tema }) => {
        localStorage.setItem('faro-idioma', idioma);
        localStorage.setItem('faro-tema', tema);
      },
      { idioma, tema },
    );
    const ruta = `${origen}/encuesta.html?modo=abierta&idioma=${idioma}`;
    const pagina = await contexto.newPage();
    const solicitudes = [];
    contexto.on('request', (r) => {
      if (new URL(r.url()).pathname === '/encuesta/responder-abierta') {
        solicitudes.push(r.postDataJSON());
      }
    });
    await entrar(pagina, ruta);
    await comprobarPortadaAbierta(pagina, idioma, tema);
    await comprobarEntradaConCodigo(pagina, idioma);
    await comprobarPortadaAbierta(pagina, idioma, tema);
    await enviarAbierta(contexto, pagina, ruta, idioma === 'es' && tema === 'claro' && ancho === ANCHO_MOVIL);
    await pagina.locator('#encuesta-gracias').waitFor();
    assert.deepEqual(solicitudes, [
      {
        respuestas: {
          informe: 'sin_ver',
          facilidad: 4,
          dificultad: 'nada',
          acompanamiento: 'por_mi_cuenta',
          recomendacion: 'si',
        },
      },
    ]);
    await pagina.reload();
    await pagina.locator('#encuesta-gracias').waitFor();
    assert.equal(await pagina.locator('#encuesta-empezar').isVisible(), false);
    assert.equal(solicitudes.length, 1);
  } finally {
    await contexto.close();
  }
}

test('encuesta abierta en castellano y catalán, móvil y escritorio, tema claro y oscuro', async (t) => {
  const recursos = recursosDelCaso(t);
  const carpeta = await recursos.abrir(
    'certificados de la encuesta abierta',
    () => mkdtempSync(join(tmpdir(), 'faro-encuesta-abierta-')),
    (ruta) => rmSync(ruta, { recursive: true, force: true }),
  );
  const servidor = await recursos.abrir('portal de ensayo', () => servidorDePrueba(carpeta, []), cerrarServidor);
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const origen = `https://127.0.0.1:${servidor.address().port}`;
  const navegador = await lanzarConPlazo(chromium, { headless: true, env: entornoParaLanzar() }, t.name, { recursos });
  for (const idioma of ['es', 'ca']) {
    for (const tema of ['claro', 'oscuro']) {
      for (const ancho of [ANCHO_MOVIL, ANCHO_ESCRITORIO]) {
        await t.test(`${idioma} · ${tema} · ${ancho}`, () => probarAbierta(navegador, origen, { idioma, tema, ancho }));
      }
    }
  }
});
