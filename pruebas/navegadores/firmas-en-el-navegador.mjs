import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { TEXTOS_CREDITOS as ES } from '../../web/idiomas/es/creditos.js';
import { versionDelServicio } from '../../web/scripts/version-del-servicio.js';
import { crearFixture } from './fixture.ts';
import {
  abrirPerfil,
  argumentos,
  construccionEnsayada,
  esperarServiceWorkerActivado,
  PLAZO_MS,
  preferenciasDelRecorrido,
  primerMensaje,
  RESPUESTA_DEL_MOTOR,
  servible,
} from './paquete-comun.mjs';

const SERVICIO = 'web/service-worker.js';
const FIRMA = 'web/firmas/manifiesto.firma.json';
const MANIFIESTO = 'web/firmas/manifiesto.json';
const ACTIVAR = 'ACTIVATE_UPDATE';
const CADA_MS = 1000;
const SIN_RESPUESTA_MS = 15_000;
const CIFRAS_DE_LA_FIRMA = 16;
const ULTIMOS_AVISOS = 5;
const POR_UNA_NAVEGACION = /Execution context was destroyed|navigation/u;

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const comoTexto = (clave) =>
  new RegExp(`^${ES[clave].replace(/[.*+?^$()|[\]\\]/gu, '\\$&').replace(/\{\w+\}/gu, '.+')}$`, 'u');

function conmutable(inicial) {
  let actual = inicial;
  const de = (campo) => ({ get: () => actual[campo], enumerable: true });
  return Object.defineProperties(
    {
      cambiar: (otra) => {
        actual = otra;
      },
      leer: (ruta) => actual.leer(ruta),
    },
    { worker: de('worker'), fichas: de('fichas'), resumen: de('resumen'), directorio: de('directorio') },
  );
}

function malFirmada(artefacto) {
  const original = artefacto.leer(FIRMA);
  const firma = JSON.parse(original.toString('utf8'));
  const bytes = Buffer.from(firma.declaracion.firmas[0].firma, 'base64');
  bytes[0] ^= 1;
  firma.declaracion.firmas[0].firma = bytes.toString('base64');
  const alterada = Buffer.from(`${JSON.stringify(firma, null, 2)}\n`);
  const servicio = artefacto.leer(SERVICIO).toString('utf8');
  assert.equal(servicio.split(sha(original)).length - 1, 1, 'FIRMAS lleva la huella de la firma publicada');
  const mutado = Buffer.from(servicio.replace(sha(original), sha(alterada)));
  const leer = (ruta) => ({ [FIRMA]: alterada, [SERVICIO]: mutado })[ruta] ?? artefacto.leer(ruta);
  return { ...artefacto, leer };
}

async function aunqueSeRecargue(pagina, funcion, argumento) {
  for (let intento = 0; ; intento += 1) {
    try {
      return await pagina.evaluate(funcion, argumento);
    } catch (error) {
      if (!POR_UNA_NAVEGACION.test(String(error)) || intento * CADA_MS > PLAZO_MS) {
        throw error;
      }
      await pagina.waitForLoadState('load');
    }
  }
}

function comoInstalacionPublica(artefacto) {
  const servir = artefacto.worker.default.fetch.bind(artefacto.worker.default);
  const fetch = async (peticion, entorno) => {
    const respuesta = await servir(peticion, entorno);
    if (!respuesta.ok || new URL(peticion.url).pathname !== '/inicio.html') {
      return respuesta;
    }
    const cabeceras = new Headers(respuesta.headers);
    cabeceras.set('x-faro-portal', 'publico');
    return new Response(respuesta.body, { status: respuesta.status, headers: cabeceras });
  };
  return { ...artefacto, worker: { ...artefacto.worker, default: { ...artefacto.worker.default, fetch } } };
}

async function esperarElPaquete(pagina) {
  await pagina.waitForFunction(
    async () => {
      const copias = (await caches.keys()).filter((nombre) => nombre.startsWith('faro-paquete-'));
      const claves = copias.length === 1 ? await (await caches.open(copias[0])).keys() : [];
      return claves.some((clave) => new URL(clave.url).pathname.endsWith('/manifiesto.json'));
    },
    undefined,
    { timeout: PLAZO_MS, polling: CADA_MS },
  );
}

async function instalar(pagina, origen) {
  assert.equal((await pagina.goto(`${origen}/inicio.html`))?.status(), ESTADO_HTTP.correcto);
  await esperarServiceWorkerActivado(pagina);
  await pagina.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: PLAZO_MS });
}

async function verificable(pagina, origen) {
  await pagina.goto(`${origen}/verificable.html`);
  await pagina.locator('#verificable-resultado:not([hidden])').waitFor({ timeout: PLAZO_MS });
  return {
    veredicto: await pagina.locator('#verificable-estado').innerText(),
    firma: await pagina.locator('#verificable-firma').innerText(),
    comparados: await pagina.locator('#verificable-lista li').count(),
  };
}

async function elMotorResponde(pagina, origen) {
  await pagina.goto(`${origen}/recorrido.html`);
  return (await primerMensaje(pagina)).length > 0;
}

function firmaEnLaCopia(pagina) {
  return aunqueSeRecargue(pagina, async () => ({
    copias: await caches.keys(),
    firma: await fetch('firmas/manifiesto.firma.json', { cache: 'no-store' }).then((respuesta) => respuesta.status),
    version: await fetch('motor/copia-comprobada.json', { cache: 'no-store' })
      .then((respuesta) => respuesta.json())
      .then(({ version }) => version, String),
  }));
}

async function actualizarA(pagina, versionNueva) {
  await pagina.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  const limite = Date.now() + PLAZO_MS;
  for (;;) {
    const visto = await aunqueSeRecargue(
      pagina,
      async (tipo) => {
        const registro = await navigator.serviceWorker.getRegistration();
        registro?.waiting?.postMessage({ type: tipo });
        const pendiente = Boolean(registro?.installing || registro?.waiting);
        const sonda = pendiente
          ? null
          : await fetch('motor/copia-comprobada.json', { cache: 'no-store' })
              .then((respuesta) => respuesta.json())
              .then(({ version }) => version, String);
        return { pendiente, sonda, controlada: navigator.serviceWorker.controller !== null };
      },
      ACTIVAR,
    );
    if (visto.controlada && !visto.pendiente && visto.sonda === versionNueva) {
      return;
    }
    assert.ok(Date.now() < limite, `La versión firmada no ha tomado el control: ${JSON.stringify(visto)}`);
    await pagina.waitForTimeout(CADA_MS);
  }
}

async function conPerfil(motor, artefacto, hacer) {
  const temporal = mkdtempSync(join(realpathSync(tmpdir()), `faro-firmas-${motor}-`));
  mkdirSync(join(temporal, 'app'));
  mkdirSync(join(temporal, 'cache'));
  const fixture = await crearFixture(artefacto);
  try {
    const contexto = await abrirPerfil(motor, temporal, fixture.origen);
    try {
      await contexto.addInitScript(preferenciasDelRecorrido);
      return await hacer(contexto, fixture.origen, fixture);
    } finally {
      await contexto.close();
    }
  } finally {
    await fixture.cerrar();
    rmSync(temporal, { recursive: true, force: true });
  }
}

const opciones = argumentos({ anterior: { type: 'string' } });
assert.ok(opciones.anterior, 'Falta --anterior <dist sin raíz de firmas>');
const sinRaiz = (await servible(resolve(opciones.anterior))).artefacto;
construccionEnsayada(resolve(opciones.anterior));
assert.throws(() => sinRaiz.leer(FIRMA), undefined, '--anterior es una construcción sin firma');

for (const { nombre, carpeta } of opciones.artefactos) {
  construccionEnsayada(carpeta);
  const firmada = (await servible(carpeta)).artefacto;
  const version = versionDelServicio(firmada.leer(SERVICIO).toString('utf8'));
  const huellaDeLaFirma = sha(firmada.leer(FIRMA)).slice(0, CIFRAS_DE_LA_FIRMA);
  const manifiesto = JSON.parse(firmada.leer(MANIFIESTO).toString('utf8'));
  const publicos = Object.keys(manifiesto.archivos).length - (manifiesto.sin_copia?.length ?? 0);
  for (const motor of opciones.motores) {
    test(`${nombre} en ${motor}: instalación limpia de la web firmada y uso sin conexión`, async () => {
      await conPerfil(motor, comoInstalacionPublica(firmada), async (contexto, origen, fixture) => {
        const pagina = contexto.pages()[0] ?? (await contexto.newPage());
        await instalar(pagina, origen);
        const visto = await verificable(pagina, origen);
        assert.match(visto.veredicto, comoTexto('verificable.veredicto.verificado'));
        assert.equal(visto.firma, ES['verificable.firma.comprobada']);
        assert.equal(visto.comparados, publicos, 'compara todo lo que nombra el manifiesto y se sirve a cualquiera');
        const guardado = await firmaEnLaCopia(pagina);
        assert.equal(guardado.firma, ESTADO_HTTP.correcto);
        assert.ok(
          guardado.copias.some((copia) => copia.endsWith(`:${version}+${huellaDeLaFirma}`)),
          guardado.copias,
        );
        assert.ok(await elMotorResponde(pagina, origen), 'el motor responde con la web firmada');
        await esperarElPaquete(pagina);
        await contexto.setOffline(true);
        await fixture.apagar();
        assert.ok(await elMotorResponde(pagina, origen), 'sin conexión, el motor vuelve a arrancar y responde');
        const sinRed = await verificable(pagina, origen);
        assert.match(sinRed.veredicto, comoTexto('verificable.veredicto.verificado'));
      });
    });

    test(`${nombre} en ${motor}: de la web sin raíz a la firmada, con otra pestaña abierta`, async () => {
      const servida = conmutable(sinRaiz);
      await conPerfil(motor, servida, async (contexto, origen) => {
        const pagina = contexto.pages()[0] ?? (await contexto.newPage());
        await instalar(pagina, origen);
        const antes = await verificable(pagina, origen);
        assert.equal(antes.veredicto, ES['verificable.veredicto.sin-manifiesto']);
        assert.equal(antes.firma, ES['verificable.firma.sin-activar']);
        const abierta = await contexto.newPage();
        assert.ok(await elMotorResponde(abierta, origen));
        await abierta.evaluate(() => {
          globalThis.__faroPestanaAbierta = true;
        });
        const mensajes = await abierta.locator('#conversacion .rc-mensaje').count();
        servida.cambiar(firmada);
        await pagina.goto(`${origen}/inicio.html`);
        await actualizarA(pagina, version);
        assert.equal(await abierta.evaluate(() => globalThis.__faroPestanaAbierta), true);
        assert.equal(await abierta.locator('#conversacion .rc-mensaje').count(), mensajes);
        const despues = await verificable(pagina, origen);
        assert.match(despues.veredicto, comoTexto('verificable.veredicto.verificado'));
        assert.equal(despues.firma, ES['verificable.firma.comprobada']);
        assert.ok(await elMotorResponde(pagina, origen), 'el motor de la versión firmada responde');
        assert.ok(await elMotorResponde(abierta, origen), 'la pestaña abierta, recargada, usa la versión firmada');
        assert.equal((await firmaEnLaCopia(abierta)).version, version);
      });
    });

    test(`${nombre} en ${motor}: una web mal firmada se rechaza a la vista`, async () => {
      await conPerfil(motor, malFirmada(firmada), async (contexto, origen) => {
        const pagina = contexto.pages()[0] ?? (await contexto.newPage());
        const consola = [];
        contexto.on('console', (mensaje) => consola.push(mensaje.text()));
        await instalar(pagina, origen);
        const visto = await verificable(pagina, origen);
        assert.equal(visto.veredicto, ES['verificable.veredicto.firma-no-valida']);
        assert.equal(visto.firma, ES['verificable.firma.no-valida'].replace('{motivo}', 'firma-no-valida'));
        assert.equal(visto.comparados, 0);
        await pagina.goto(`${origen}/recorrido.html`);
        await pagina.locator('#conversacion .rc-mensaje').first().waitFor({ timeout: PLAZO_MS });
        await pagina.locator('#mensaje').fill('Soy conductor de autobús urbano');
        await pagina.locator('#mensaje').press('Enter');
        await pagina.waitForTimeout(SIN_RESPUESTA_MS);
        assert.equal(
          await pagina.locator(RESPUESTA_DEL_MOTOR).count(),
          0,
          'el motor no responde con una firma que no vale',
        );
        assert.ok(
          consola.some((texto) => texto.includes('el motor del dispositivo no ha podido responder')),
          `el Worker dice por qué no arranca: ${consola.slice(-ULTIMOS_AVISOS).join(' | ')}`,
        );
      });
    });
  }
}
