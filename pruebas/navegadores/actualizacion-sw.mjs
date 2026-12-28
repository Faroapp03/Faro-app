import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { versionDelServicio } from '../../web/scripts/version-del-servicio.js';
import { crearFixture } from './fixture.ts';
import {
  abrirPerfil,
  argumentos,
  construccionEnsayada,
  esperarServiceWorkerActivado,
  PLAZO_MS,
  servible,
} from './paquete-comun.mjs';

const MARCA = 'marca-sintetica-de-la-actualizacion';
const BASE_DE_DATOS = 'faro-ensayo-actualizacion';
const ACTIVAR = 'ACTIVATE_UPDATE';

function versionDe(carpeta) {
  const fuente = readFileSync(join(carpeta, 'web/service-worker.js'), 'utf8');
  const version = versionDelServicio(fuente);
  assert.ok(version, 'service-worker.js declara su VERSION');
  return version;
}

function conmutable(inicial) {
  let actual = inicial;
  return {
    cambiar: (otra) => {
      actual = otra;
    },
    get worker() {
      return actual.worker;
    },
    get fichas() {
      return actual.fichas;
    },
    get resumen() {
      return actual.resumen;
    },
    get directorio() {
      return actual.directorio;
    },
    leer: (ruta) => actual.leer(ruta),
  };
}

function estadoGuardado(pagina) {
  return aunqueSeRecargue(
    pagina,
    async ({ marca, base }) => {
      const abrir = () =>
        new Promise((ok, fallo) => {
          const peticion = indexedDB.open(base, 1);
          peticion.onupgradeneeded = () => peticion.result.createObjectStore('marcas');
          peticion.onsuccess = () => ok(peticion.result);
          peticion.onerror = () => fallo(peticion.error);
        });
      const bd = await abrir();
      const enIdb = await new Promise((ok, fallo) => {
        const lectura = bd.transaction('marcas').objectStore('marcas').get('marca');
        lectura.onsuccess = () => ok(lectura.result ?? null);
        lectura.onerror = () => fallo(lectura.error);
      });
      bd.close();
      const registro = await navigator.serviceWorker.getRegistration();
      return {
        sesion: sessionStorage.getItem('faro-ensayo') === marca,
        preferencias: localStorage.getItem('faro-ensayo') === marca,
        indexedDb: enIdb === marca,
        clavesLocalStorage: Object.keys(localStorage).sort(),
        copias: (await caches.keys()).sort(),
        controlador: navigator.serviceWorker.controller?.scriptURL ?? null,
        activo: registro?.active?.state ?? null,
        enEspera: Boolean(registro?.waiting),
      };
    },
    { marca: MARCA, base: BASE_DE_DATOS },
  );
}

function guardarMarcas(pagina) {
  return pagina.evaluate(
    async ({ marca, base }) => {
      sessionStorage.setItem('faro-ensayo', marca);
      localStorage.setItem('faro-ensayo', marca);
      await new Promise((ok, fallo) => {
        const peticion = indexedDB.open(base, 1);
        peticion.onupgradeneeded = () => peticion.result.createObjectStore('marcas');
        peticion.onerror = () => fallo(peticion.error);
        peticion.onsuccess = () => {
          const escritura = peticion.result.transaction('marcas', 'readwrite');
          escritura.objectStore('marcas').put(marca, 'marca');
          escritura.oncomplete = () => {
            peticion.result.close();
            ok();
          };
          escritura.onerror = () => fallo(escritura.error);
        };
      });
    },
    { marca: MARCA, base: BASE_DE_DATOS },
  );
}

async function visitaAnterior(motor, carpeta, origen) {
  const contexto = await abrirPerfil(motor, carpeta, origen);
  try {
    const pagina = contexto.pages()[0] ?? (await contexto.newPage());
    assert.equal((await pagina.goto(`${origen}/inicio.html`))?.status(), ESTADO_HTTP.correcto);
    await esperarServiceWorkerActivado(pagina);
    await pagina.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: PLAZO_MS });
    await guardarMarcas(pagina);
    return { contexto, pagina };
  } catch (error) {
    await contexto.close();
    throw error;
  }
}

const POR_UNA_NAVEGACION = /Execution context was destroyed|navigation/u;
const RECARGA_INTERRUMPIDA = /NS_BINDING_ABORTED/u;
const CADA_MS = 1000;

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

async function cambiarDeVersion(pagina, copiaVieja, versionNueva) {
  await pagina.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration()).update();
  });
  const limite = Date.now() + PLAZO_MS;
  for (;;) {
    const visto = await aunqueSeRecargue(
      pagina,
      async ({ vieja, tipo }) => {
        const registro = await navigator.serviceWorker.getRegistration();
        registro?.waiting?.postMessage({ type: tipo });
        return {
          controlada: navigator.serviceWorker.controller !== null,
          activo: registro?.active?.state ?? null,
          instalando: registro?.installing?.state ?? null,
          enEspera: registro?.waiting?.state ?? null,
          copiaVieja: (await caches.keys()).includes(vieja),
          sonda:
            registro?.installing || registro?.waiting
              ? null
              : await fetch('motor/copia-comprobada.json', { cache: 'no-store' })
                  .then((respuesta) => respuesta.json())
                  .then(({ version }) => version, String),
        };
      },
      { vieja: copiaVieja, tipo: ACTIVAR },
    );
    const { controlada, instalando, enEspera, copiaVieja: queda, sonda } = visto;
    if (controlada && sonda === versionNueva && !instalando && !enEspera && !queda) {
      break;
    }
    assert.ok(
      Date.now() < limite,
      `La versión nueva no ha tomado el control en ${PLAZO_MS} ms: ${JSON.stringify(visto)}`,
    );
    await pagina.waitForTimeout(CADA_MS);
  }
  return siguienteVisita(pagina);
}

async function siguienteVisita(pagina) {
  await pagina.waitForLoadState('load');
  await aunqueSeRecargue(pagina, () => {
    globalThis.__faroAntesDeLaRecarga = true;
  });
  return pagina.reload().then(
    () => false,
    async (error) => {
      if (!RECARGA_INTERRUMPIDA.test(String(error))) {
        throw error;
      }
      await esperarOtroDocumento(pagina);
      return true;
    },
  );
}

async function esperarOtroDocumento(pagina) {
  const limite = Date.now() + PLAZO_MS;
  while (await aunqueSeRecargue(pagina, () => globalThis.__faroAntesDeLaRecarga === true)) {
    assert.ok(Date.now() < limite, 'La página no ha llegado a recargarse');
    await pagina.waitForTimeout(CADA_MS);
  }
  await pagina.waitForLoadState('load');
}

async function actualizar({ motor, anterior, nueva }) {
  const temporal = mkdtempSync(join(realpathSync(tmpdir()), `faro-actualizacion-${motor}-`));
  mkdirSync(join(temporal, 'app'));
  mkdirSync(join(temporal, 'cache'));
  const servida = conmutable(anterior.artefacto);
  const fixture = await crearFixture(servida);
  try {
    const { contexto, pagina } = await visitaAnterior(motor, temporal, fixture.origen);
    try {
      const antes = await estadoGuardado(pagina);
      const copiaVieja = antes.copias.find((c) => c.includes(`:${anterior.version}`));
      servida.cambiar(nueva.artefacto);
      const recargaInterrumpida = await cambiarDeVersion(pagina, copiaVieja, nueva.version);
      const despues = await estadoGuardado(pagina);
      const servido = await aunqueSeRecargue(pagina, async () => (await fetch('service-worker.js')).text());
      const versionServida = versionDelServicio(servido);
      return { antes, despues, copiaVieja, versionNueva: nueva.version, versionServida, recargaInterrumpida };
    } finally {
      await contexto.close();
    }
  } finally {
    await fixture.cerrar();
    rmSync(temporal, { recursive: true, force: true });
  }
}

const opciones = argumentos({ anterior: { type: 'string' }, 'worker-privado': { type: 'string' } });
assert.ok(opciones.anterior, 'Falta --anterior <dist>');
const registro = {};
after(() => {
  if (opciones.salida) {
    mkdirSync(opciones.salida, { recursive: true });
    writeFileSync(join(opciones.salida, 'actualizacion-sw.json'), `${JSON.stringify(registro, null, 1)}\n`);
  }
});

const carpetaAnterior = resolve(opciones.anterior);
registro.construcciones = { anterior: construccionEnsayada(carpetaAnterior) };
const anterior = {
  artefacto: (await servible(carpetaAnterior, opciones['worker-privado'])).artefacto,
  version: versionDe(carpetaAnterior),
};
for (const { nombre, carpeta } of opciones.artefactos) {
  registro.construcciones[nombre] = construccionEnsayada(carpeta);
  const nueva = {
    artefacto: (await servible(carpeta, opciones['worker-privado'])).artefacto,
    version: versionDe(carpeta),
  };
  for (const motor of opciones.motores) {
    const conserva = 'conserva sesión, preferencias e IndexedDB';
    const titulo = `actualización del service worker a ${nombre} en ${motor}: ${conserva}`;
    test(titulo, async () => {
      let r;
      try {
        r = await actualizar({ motor, anterior, nueva });
      } catch (error) {
        registro[`${nombre} · ${motor}`] = { fallo: String(error).split('\n')[0] };
        throw error;
      }
      registro[`${nombre} · ${motor}`] = r;
      registro.recargasInterrumpidas = (registro.recargasInterrumpidas ?? 0) + (r.recargaInterrumpida ? 1 : 0);
      assert.ok(r.copiaVieja, 'La versión anterior tenía su copia');
      assert.deepEqual([r.antes.sesion, r.antes.preferencias, r.antes.indexedDb], [true, true, true]);
      assert.deepEqual([r.despues.sesion, r.despues.preferencias, r.despues.indexedDb], [true, true, true]);
      assert.deepEqual(
        r.antes.clavesLocalStorage.filter((clave) => !r.despues.clavesLocalStorage.includes(clave)),
        [],
        'Las preferencias siguen todas',
      );
      assert.equal(r.versionServida, nueva.version);
      assert.ok(!r.despues.copias.includes(r.copiaVieja), 'La copia de la versión anterior ha desaparecido');
      assert.ok(
        r.despues.copias.some((c) => c.includes(`:${nueva.version}`)),
        'Está la copia de la versión nueva',
      );
      assert.equal(r.despues.activo, 'activated');
    });
  }
}
