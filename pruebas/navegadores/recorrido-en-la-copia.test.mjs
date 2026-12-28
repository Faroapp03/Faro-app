import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { catalogoDeListas, lineaDelValor } from '../../herramientas/web/servicio/servicio-publicado.ts';
import { politicaSeccionesInicial, VERSION_SECCIONES_PUBLICAS } from '../../src/administracion/secciones-web.js';
import { webConstruida } from '../ayudas/web-construida.ts';
import {
  entornoDelNavegador,
  identidadAlArrancar,
  instalarServiceWorker,
  MOTORES,
  OPCIONES_DE_CONTEXTO,
  PLAZO_DE_ARRANQUE_MS,
  sinLasFirmasDeLaConstruccion,
  TOPE_DE_INSTALACION_MS,
} from './paquete-comun.mjs';
import { abrirNavegador, cerrarServidor, conPlazo, recursosDelCaso } from './recursos-del-caso.mjs';

const WEB = new URL(`${pathToFileURL(webConstruida()).href}/`);
const FUENTE = sinLasFirmasDeLaConstruccion(readFileSync(new URL('service-worker.js', WEB), 'utf8'));
const MODULOS = {
  'paquete-sin-conexion.js': new URL('../../web/scripts/paquete-sin-conexion.js', import.meta.url),
  'avance-de-la-preparacion.js': new URL('../../web/scripts/recorrido/avance-de-la-preparacion.js', import.meta.url),
};
const html = (titulo) => `<!doctype html><html lang="es"><title>${titulo}</title><h1>${titulo}</h1></html>`;
const PAGINAS = {
  'inicio.html': html('Inicio público'),
  'sin-conexion.html': html('Sin conexión'),
  'recorrido.html': html('Tu recorrido'),
};
const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');
const CIFRAS_DEL_PAQUETE = 16;
const DATOS = '{"datos":1}';
const MANIFIESTO = JSON.stringify({ 'datos.json': { sha256: sha256(DATOS) } });
const PAQUETE = sha256(MANIFIESTO).slice(0, CIFRAS_DEL_PAQUETE);
const SECCIONES = JSON.stringify({
  version: VERSION_SECCIONES_PUBLICAS,
  autoridad: '11111111-1111-4111-8111-111111111111',
  revision: 0,
  secciones: { ...politicaSeccionesInicial(), recorrido: true },
});
const PLAZO_MS = 30_000;
const HTTP_CORRECTO = 200;
const HTTP_NO_ENCONTRADO = 404;
const HTTP_NO_DISPONIBLE = 503;
const BASES = ['/', '/Mis%20documentos/A%C3%B1o%202026/'];
const TRABAJADOR_ROTO =
  "self.addEventListener('install', (evento) => evento.waitUntil(Promise.reject(new Error('worker roto de la prueba'))));";
const PARTE_DEL_TOPE = 3;
const FALLO_EN_EL_ACTO_MS = TOPE_DE_INSTALACION_MS / PARTE_DEL_TOPE;

function trabajador() {
  const { 'recorrido.html': recorrido, ...fijas } = PAGINAS;
  const catalogo = catalogoDeListas({
    ARCHIVOS: Object.keys(PAGINAS),
    BAJO_DEMANDA: [],
    PAGINAS_DE_SECCIONES: [['recorrido.html', sha256(recorrido)]],
    HUELLAS_DE_ARCHIVOS: Object.entries(fijas).map(([ruta, cuerpo]) => [ruta, sha256(cuerpo)]),
    COMPROBADOS: [],
  });
  let codigo = FUENTE;
  for (const [nombre, valor] of [
    ['CATALOGO', catalogo],
    ['PAQUETE', PAQUETE],
  ]) {
    assert.equal(codigo.match(lineaDelValor(nombre))?.length, 1, `service-worker.js no declara ${nombre} una vez`);
    codigo = codigo.replace(lineaDelValor(nombre), () => `var ${nombre} = ${JSON.stringify(valor)};`);
  }
  return codigo;
}

function responderLaWeb(archivo, respuesta) {
  const fijas = {
    'secciones-v3.json': ['application/json', SECCIONES],
    [`paquete/${PAQUETE}/manifiesto.json`]: ['application/json', MANIFIESTO],
    [`paquete/${PAQUETE}/datos.json`]: ['application/json', DATOS],
  };
  const [tipo, cuerpo] = fijas[archivo] ?? (PAGINAS[archivo] ? ['text/html; charset=utf-8', PAGINAS[archivo]] : []);
  if (cuerpo === undefined) {
    respuesta.writeHead(HTTP_NO_ENCONTRADO).end();
    return;
  }
  respuesta.writeHead(HTTP_CORRECTO, {
    'content-type': tipo,
    'cache-control': 'no-store',
    ...(archivo === 'inicio.html' ? { 'x-faro-portal': 'publico' } : {}),
  });
  respuesta.end(cuerpo);
}

function archivoDe(peticion, base) {
  const ruta = new URL(peticion.url ?? '/', 'http://127.0.0.1').pathname;
  return ruta.startsWith(base) ? ruta.slice(base.length) : '';
}

function responderGuion(respuesta, cuerpo) {
  respuesta.writeHead(HTTP_CORRECTO, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
  respuesta.end(cuerpo);
}

function responderElRecorrido(recorrido, respuesta) {
  if (recorrido === 'caido') {
    respuesta.writeHead(HTTP_NO_DISPONIBLE, { 'content-type': 'text/plain' }).end('caído');
    return;
  }
  respuesta.writeHead(HTTP_CORRECTO, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    ...(recorrido === 'temporal' ? { 'x-faro-recorrido': 'temporal' } : {}),
  });
  respuesta.end(PAGINAS['recorrido.html']);
}

async function abrirServidor(base, recorrido, roto = false) {
  const estado = { recorrido, sinRed: false, peticionesDelRecorrido: 0 };
  const codigo = roto ? TRABAJADOR_ROTO : trabajador();
  const servidor = createServer((peticion, respuesta) => {
    const archivo = archivoDe(peticion, base);
    const modulo = MODULOS[archivo.slice('modulos/'.length)];
    if (archivo.startsWith('modulos/') && modulo) {
      responderGuion(respuesta, readFileSync(modulo));
    } else if (estado.sinRed) {
      respuesta.destroy();
    } else if (archivo === 'service-worker.js') {
      responderGuion(respuesta, codigo);
    } else if (archivo === 'recorrido.html') {
      estado.peticionesDelRecorrido++;
      responderElRecorrido(estado.recorrido, respuesta);
    } else {
      responderLaWeb(archivo, respuesta);
    }
  });
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  return { servidor, estado, origen: `http://127.0.0.1:${servidor.address().port}${base}` };
}

function abrirPerfil(recursos, motor, carpeta) {
  return abrirNavegador(recursos, `el navegador ${motor} con su perfil`, () =>
    conPlazo(
      MOTORES[motor].launchPersistentContext(join(carpeta, 'perfil'), {
        headless: true,
        timeout: PLAZO_DE_ARRANQUE_MS,
        ...OPCIONES_DE_CONTEXTO,
        ...identidadAlArrancar(motor),
        env: entornoDelNavegador(carpeta),
      }),
      PLAZO_DE_ARRANQUE_MS,
      `el navegador ${motor} no llegó a arrancar con su perfil`,
    ),
  );
}

const estadoDeLaCopia = (pagina, origen) =>
  conPlazo(
    pagina.evaluate(async (modulos) => {
      const { escucharLaCopia, prepararPaqueteSinConexion } = await import(`${modulos}paquete-sin-conexion.js`);
      const { estadoDeLaCopia: estado } = await import(`${modulos}avance-de-la-preparacion.js`);
      const copia = await new Promise((resolver) => {
        const dejar = escucharLaCopia((avance) => {
          if (avance.archivos === null) {
            dejar();
            resolver(avance);
          }
        });
        void prepararPaqueteSinConexion();
      });
      return estado({ copia, listo: true });
    }, `${origen}modulos/`),
    PLAZO_MS,
    'la página no llegó a saber cómo ha quedado la copia sin conexión (escucharLaCopia)',
  );

async function tieneElRecorrido() {
  const base = new URL('./', location.href).href;
  const nombre = (await caches.keys()).find((copia) => copia.startsWith(`faro:${base}:`));
  return Boolean(nombre && (await (await caches.open(nombre)).match(new URL('recorrido.html', base).href)));
}
const enLaCopia = (pagina) =>
  conPlazo(pagina.evaluate(tieneElRecorrido), PLAZO_MS, 'no se pudo leer si recorrido.html está en la copia');

async function navegar(pagina, url) {
  const estado = (await pagina.goto(url, { waitUntil: 'load', timeout: PLAZO_MS }))?.status();
  return { titulo: await conPlazo(pagina.title(), PLAZO_MS, `el título de ${url} no se pudo leer`), estado };
}

async function esperarEnLaCopia(pagina) {
  await pagina.waitForFunction(tieneElRecorrido, null, { timeout: PLAZO_MS });
}

async function sinElRecorridoAlInstalar({ motor, base, estado, origen }, pagina) {
  assert.equal(await enLaCopia(pagina), false, 'la instalación sigue sin recorrido.html');
  assert.equal(await estadoDeLaCopia(pagina, origen), 'empezar', 'sin recorrido.html, la copia no está lista');
  estado.recorrido = 'real';
  const conRed = await navegar(pagina, `${origen}recorrido.html`);
  assert.equal(conRed.titulo, 'Tu recorrido');
  await esperarEnLaCopia(pagina);
  estado.sinRed = true;
  const peticiones = estado.peticionesDelRecorrido;
  const sinRed = await navegar(pagina, `${origen}recorrido.html`);
  assert.equal(sinRed.titulo, 'Tu recorrido', 'sin red, el recorrido abre desde la copia');
  assert.equal(estado.peticionesDelRecorrido, peticiones, 'sin llegar al servidor');
  assert.equal(await estadoDeLaCopia(pagina, origen), 'lista');
  console.log(
    `${motor} ${base}: sin recorrido.html al instalar, «empezar»; tras navegar con red, sin red abre y «lista»`,
  );
}

async function conLaSesionTemporal({ motor, base, estado, origen }, pagina) {
  const conRed = await navegar(pagina, `${origen}recorrido.html`);
  assert.equal(conRed.titulo, 'Tu recorrido', 'con red, la página real');
  assert.equal(await enLaCopia(pagina), false, 'la página de la sesión temporal no entra en la copia');
  const anunciada = await estadoDeLaCopia(pagina, origen);
  estado.sinRed = true;
  const sinRed = await navegar(pagina, `${origen}recorrido.html`);
  assert.equal(sinRed.estado, HTTP_NO_DISPONIBLE, 'sin red, la página de estado del service worker');
  assert.match(
    (await pagina.textContent('main')) ?? '',
    /Para comprobar tu acceso hace falta conexión\./,
    'sin red, hace falta conexión para el acceso: ni el recorrido ni la página de sin conexión de la copia',
  );
  assert.equal(await enLaCopia(pagina), false);
  console.log(`${motor} ${base}: sesión temporal, la copia dice «${anunciada}»; sin red, «${sinRed.titulo}»`);
}

async function conElWorkerRoto({ motor, base, origen }, pagina) {
  const inicio = performance.now();
  await assert.rejects(instalarServiceWorker(pagina, origen, PLAZO_MS), (error) => {
    assert.match(error.message, /^la instalación del service worker falló: quedó redundant a los \d+ ms, sin agotar/u);
    assert.match(error.message, /ciclo: installing a los \d+ ms, .*redundant a los \d+ ms$/u);
    assert.doesNotMatch(error.message, /tope agotado/u);
    return true;
  });
  const ms = Math.round(performance.now() - inicio);
  assert.ok(ms < FALLO_EN_EL_ACTO_MS, `el fallo tardó ${ms} ms: más de ${FALLO_EN_EL_ACTO_MS} ms`);
  console.log(`${motor} ${base}: con el worker roto, la instalación falla en ${ms} ms, sin agotar el tope`);
}

async function ensayo(t, { motor, base, recorrido, roto = false }, fase) {
  const recursos = recursosDelCaso(t);
  const { estado, origen } = await recursos.abrir(
    'el servidor de ensayo',
    () => abrirServidor(base, recorrido, roto),
    ({ servidor }) => cerrarServidor(servidor),
  );
  const carpeta = await recursos.abrir(
    'la carpeta del perfil',
    () => mkdtempSync(join(realpathSync(tmpdir()), `faro-recorrido-${motor}-`)),
    (ruta) => rmSync(ruta, { recursive: true, force: true }),
  );
  mkdirSync(join(carpeta, 'app'));
  mkdirSync(join(carpeta, 'cache'));
  const perfil = await abrirPerfil(recursos, motor, carpeta);
  const pagina =
    perfil.pages()[0] ?? (await conPlazo(perfil.newPage(), PLAZO_MS, 'no se pudo abrir una pestaña nueva'));
  if (roto) {
    await fase({ motor, base, estado, origen }, pagina);
    return;
  }
  const instalacionMs = await instalarServiceWorker(pagina, origen, PLAZO_MS);
  console.log(`${motor} ${base}: el service worker se instaló en ${Math.round(instalacionMs)} ms`);
  await fase({ motor, base, estado, origen }, pagina);
}

for (const [nombre, motor] of [
  ['Chromium', 'chromium'],
  ['Firefox', 'firefox'],
  ['WebKit', 'webkit'],
]) {
  for (const base of BASES) {
    test(`${nombre}: sin recorrido.html al instalar, la copia no está lista hasta guardarla con red (${base})`, (t) =>
      ensayo(t, { motor, base, recorrido: 'caido' }, sinElRecorridoAlInstalar));
    test(`${nombre}: la página de la sesión temporal no entra en la copia (${base})`, (t) =>
      ensayo(t, { motor, base, recorrido: 'temporal' }, conLaSesionTemporal));
  }
  test(`${nombre}: con un worker roto, la instalación falla en el acto y lo dice (redundant, no tope)`, (t) =>
    ensayo(t, { motor, base: BASES[0], recorrido: 'real', roto: true }, conElWorkerRoto));
}
