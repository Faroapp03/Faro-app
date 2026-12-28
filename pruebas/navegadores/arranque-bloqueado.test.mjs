import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { test } from 'node:test';
import { politicaSeccionesInicial, VERSION_SECCIONES_PUBLICAS } from '../../src/administracion/secciones-web.js';
import { webConstruida } from '../ayudas/web-construida.ts';
import { argumentos, arrancar, contextoLimpio, PRIMER_MENSAJE, preferenciasDelRecorrido } from './paquete-comun.mjs';
import { cerrarServidor, recursosDelCaso } from './recursos-del-caso.mjs';

const WEB = webConstruida();
const TEXTO_DEL_BLOQUEO = 'Faro no ha podido prepararse. Vuelve a intentarlo.';
const REINTENTAR = 'Volver a intentarlo';
const CANAL = 'faro-prueba-arranque';
const ESPERA_DEL_ALMACEN_MS = 15_000;
const PLAZO_DEL_WORKER_MS = 120_000;
const HOLGURA_MS = 10_000;
const ANTES_DE_LLEGAR_MS = 1000;
const PLAZO_DE_LA_COPIA_MS = 120_000;
const PLAZO_DE_LA_PRUEBA_MS = 600_000;
const HTTP_CORRECTO = 200;
const HTTP_NO_ENCONTRADO = 404;
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const SECCIONES = JSON.stringify({
  version: VERSION_SECCIONES_PUBLICAS,
  autoridad: '11111111-1111-4111-8111-111111111111',
  revision: 0,
  secciones: { ...politicaSeccionesInicial(), recorrido: true },
});
const RESPUESTA_DEL_MOTOR = [
  '.rc-eleccion-acciones > button.rc-boton-principal:not([disabled]):visible',
  '.rc-acciones > button.rc-boton-principal[type="submit"]:not([disabled]):visible',
  '#sugerencias:not([hidden]) .rc-sugerencia:not([disabled]):visible',
  '.rc-cuerpo[data-paso="3"]',
].join(', ');
const SALIDAS_DEL_FALLO = /Volver a intentarlo|Buscar en la clasificación oficial/u;

const parche = (modo) => `
const canal = new BroadcastChannel('${CANAL}');
const modo = '${modo}';
// Cada escritura de la clave se cuenta en todos los modos; en «retener», su aviso al Worker espera a que se suelte.
let retener = modo === 'retener';
const retenidas = [];
canal.addEventListener('message', ({ data }) => {
  if (data === 'soltar') {
    retener = false;
    for (const avisar of retenidas.splice(0)) avisar();
  }
});
const guardar = IDBObjectStore.prototype.put;
IDBObjectStore.prototype.put = function (...argumentos) {
  const real = guardar.apply(this, argumentos);
  canal.postMessage({ tipo: 'put', retenida: retener, en: Date.now() });
  if (!retener) return real;
  // La escritura sigue su curso en IndexedDB; lo que se retiene es el aviso al Worker.
  const vista = { result: undefined, error: null, onsuccess: null, onerror: null };
  real.onsuccess = () => retenidas.push(() => { vista.result = real.result; vista.onsuccess?.(); });
  real.onerror = (evento) => retenidas.push(() => { vista.error = real.error; vista.onerror?.(evento); });
  return vista;
};
// Cada petición que llega al Worker se cuenta antes de atenderla; en «mudo», no se atiende.
const escuchar = globalThis.addEventListener.bind(globalThis);
globalThis.addEventListener = (tipo, oyente, opciones) => {
  if (tipo !== 'message') return escuchar(tipo, oyente, opciones);
  escuchar('message', () => canal.postMessage({ tipo: 'peticion', en: Date.now() }));
  if (modo !== 'mudo') escuchar('message', oyente, opciones);
};
`;

async function responder(peticion, respuesta) {
  const direccion = new URL(peticion.url, 'http://127.0.0.1');
  const ruta = decodeURIComponent(direccion.pathname);
  if (ruta === '/prueba/worker.js') {
    const modo = direccion.searchParams.get('modo') ?? '';
    const codigo = `import '/prueba/parche.js?modo=${encodeURIComponent(modo)}';\nimport '/scripts/motor-local/worker.js';\n`;
    respuesta.writeHead(HTTP_CORRECTO, { 'content-type': TIPOS['.js'], 'cache-control': 'no-store' }).end(codigo);
    return;
  }
  if (ruta === '/prueba/parche.js') {
    const modo = direccion.searchParams.get('modo') ?? '';
    respuesta.writeHead(HTTP_CORRECTO, { 'content-type': TIPOS['.js'], 'cache-control': 'no-store' }).end(parche(modo));
    return;
  }
  if (ruta === '/secciones-v3.json') {
    respuesta.writeHead(HTTP_CORRECTO, { 'content-type': TIPOS['.json'], 'cache-control': 'no-store' }).end(SECCIONES);
    return;
  }
  const archivo = normalize(join(WEB, ruta === '/' ? 'inicio.html' : ruta));
  if (!archivo.startsWith(WEB)) {
    respuesta.writeHead(HTTP_NO_ENCONTRADO).end();
    return;
  }
  try {
    const cuerpo = await readFile(archivo);
    respuesta
      .writeHead(HTTP_CORRECTO, { 'content-type': TIPOS[extname(archivo)] ?? 'application/octet-stream' })
      .end(cuerpo);
  } catch {
    respuesta.writeHead(HTTP_NO_ENCONTRADO).end();
  }
}

function conElParche(canal) {
  globalThis.__faroModoDelWorker = sessionStorage.getItem('faro-prueba-modo') ?? '';
  globalThis.__faroAvisos = [];
  new BroadcastChannel(canal).addEventListener('message', ({ data }) => globalThis.__faroAvisos.push(data));
  const Original = globalThis.Worker;
  globalThis.Worker = class extends Original {
    constructor(url, opciones) {
      const delMotor = String(url).includes('/scripts/motor-local/worker.js');
      super(delMotor ? `/prueba/worker.js?modo=${globalThis.__faroModoDelWorker}` : url, opciones);
    }
  };
}

async function servidorDelCaso(recursos) {
  const servidor = await recursos.abrir(
    'el servidor de ensayo',
    async () => {
      const nuevo = createServer((peticion, respuesta) => {
        responder(peticion, respuesta).catch(() => respuesta.destroy());
      });
      nuevo.listen(0, '127.0.0.1');
      await once(nuevo, 'listening');
      return nuevo;
    },
    cerrarServidor,
  );
  return `http://127.0.0.1:${servidor.address().port}`;
}

async function prepararElCaso(t, motor) {
  const recursos = recursosDelCaso(t);
  const origen = await servidorDelCaso(recursos);
  const { navegador } = await arrancar(motor, { recursos });
  return { navegador, origen };
}

async function abrirElRecorrido(navegador, origen, modo) {
  const contexto = await contextoLimpio(navegador);
  await contexto.addInitScript(preferenciasDelRecorrido);
  await contexto.addInitScript((modoInicial) => sessionStorage.setItem('faro-prueba-modo', modoInicial), modo);
  await contexto.addInitScript(conElParche, CANAL);
  const pagina = await contexto.newPage();
  await pagina.goto(`${origen}/recorrido.html`);
  await pagina.locator('#conversacion .rc-mensaje').first().waitFor({ timeout: PLAZO_DE_LA_COPIA_MS });
  await pagina.locator('#mensaje').fill(PRIMER_MENSAJE);
  await pagina.locator('#mensaje').press('Enter');
  return { contexto, pagina };
}

async function esperarElBloqueo(pagina, plazo) {
  await pagina.getByText(TEXTO_DEL_BLOQUEO, { exact: true }).waitFor({ state: 'visible', timeout: plazo });
  await pagina
    .locator('#sugerencias')
    .getByRole('button', { name: REINTENTAR, exact: true })
    .waitFor({ state: 'visible' });
  return pagina.evaluate(() => Date.now());
}

function respondeElMotor(pagina) {
  return pagina
    .locator(RESPUESTA_DEL_MOTOR)
    .filter({ hasNotText: SALIDAS_DEL_FALLO })
    .first()
    .waitFor({ state: 'visible', timeout: PLAZO_DE_LA_COPIA_MS });
}

function hayClaveGuardada(pagina) {
  return pagina.evaluate(
    () =>
      new Promise((listo) => {
        const apertura = indexedDB.open('faro-motor-local', 1);
        apertura.onsuccess = () => {
          const lectura = apertura.result.transaction('claves', 'readonly').objectStore('claves').get('secreto-firma');
          lectura.onsuccess = () => {
            listo(lectura.result instanceof CryptoKey);
            apertura.result.close();
          };
          lectura.onerror = () => listo(false);
        };
        apertura.onerror = () => listo(false);
      }),
  );
}

const { motores } = argumentos();

for (const motor of motores) {
  test(`${motor}: la clave que no se puede guardar a tiempo da el texto aprobado a los 15 s, y al soltarla se recupera`, {
    timeout: PLAZO_DE_LA_PRUEBA_MS,
  }, async (t) => {
    const { navegador, origen } = await prepararElCaso(t, motor);
    const { pagina } = await abrirElRecorrido(navegador, origen, 'retener');
    const visto = await esperarElBloqueo(pagina, PLAZO_DE_LA_COPIA_MS + ESPERA_DEL_ALMACEN_MS + HOLGURA_MS);
    const avisos = await pagina.evaluate(() => globalThis.__faroAvisos);
    assert.ok(
      avisos.some((aviso) => aviso.tipo === 'put' && aviso.retenida),
      'el Worker ha intentado guardar la clave y el aviso se ha retenido',
    );
    const peticion = avisos.find((aviso) => aviso.tipo === 'peticion');
    assert.ok(peticion, 'la petición ha llegado al Worker');
    const tras = visto - peticion.en;
    assert.ok(tras >= ESPERA_DEL_ALMACEN_MS, `el texto aparece a los 15 s, no antes: ${tras} ms`);
    assert.ok(tras < ESPERA_DEL_ALMACEN_MS + HOLGURA_MS, `y no mucho después: ${tras} ms`);
    await pagina.evaluate((canal) => {
      sessionStorage.setItem('faro-prueba-modo', '');
      new BroadcastChannel(canal).postMessage('soltar');
    }, CANAL);
    await pagina.locator('#sugerencias').getByRole('button', { name: REINTENTAR, exact: true }).click();
    await respondeElMotor(pagina);
    const escrituras = (await pagina.evaluate(() => globalThis.__faroAvisos)).filter((aviso) => aviso.tipo === 'put');
    assert.equal(escrituras.length, 1, 'la clave se ha guardado una sola vez');
    assert.equal(await hayClaveGuardada(pagina), true);
  });

  test(`${motor}: el Worker que no atiende da el texto aprobado a los 120 s, y «Volver a intentarlo» responde con otro`, {
    timeout: PLAZO_DE_LA_PRUEBA_MS,
  }, async (t) => {
    const { navegador, origen } = await prepararElCaso(t, motor);
    const { pagina } = await abrirElRecorrido(navegador, origen, 'mudo');
    const visto = await esperarElBloqueo(pagina, PLAZO_DE_LA_COPIA_MS + PLAZO_DEL_WORKER_MS + HOLGURA_MS);
    const avisos = await pagina.evaluate(() => globalThis.__faroAvisos);
    const peticion = avisos.find((aviso) => aviso.tipo === 'peticion');
    assert.ok(peticion, 'la petición ha llegado al Worker, que no la atiende');
    const tras = visto - peticion.en;
    assert.ok(
      tras >= PLAZO_DEL_WORKER_MS - ANTES_DE_LLEGAR_MS,
      `el texto aparece a los 120 s de la petición: ${tras} ms`,
    );
    assert.ok(tras < PLAZO_DEL_WORKER_MS + HOLGURA_MS, `y no mucho después: ${tras} ms`);
    await pagina.evaluate(() => sessionStorage.setItem('faro-prueba-modo', ''));
    await pagina.evaluate(() => {
      globalThis.__faroModoDelWorker = '';
    });
    await pagina.locator('#sugerencias').getByRole('button', { name: REINTENTAR, exact: true }).click();
    await respondeElMotor(pagina);
    const escrituras = (await pagina.evaluate(() => globalThis.__faroAvisos)).filter((aviso) => aviso.tipo === 'put');
    assert.equal(escrituras.length, 1, 'el Worker nuevo guarda la clave una sola vez');
    assert.equal(await hayClaveGuardada(pagina), true);
  });
}
