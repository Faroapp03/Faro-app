import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { MARCADOR_DEL_INICIO, paginasDelServicio } from '../../herramientas/web/servicio/politica-del-servicio.ts';
import { listasDelCatalogo, valoresDelServicio } from '../../herramientas/web/servicio/servicio-publicado.ts';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { TEXTOS_INSTALACION as INSTALACION_CA } from '../../web/idiomas/ca/instalacion.js';
import { TEXTOS_INSTALACION as INSTALACION_ES } from '../../web/idiomas/es/instalacion.js';
import { crearFixture } from './fixture.ts';
import {
  argumentos,
  arrancar,
  construccionEnsayada,
  contextoDelRecorrido,
  esperarServiceWorkerActivado,
  PLAZO_MS,
  recortar,
  servible,
} from './paquete-comun.mjs';

const PREFIJO_DE_LAS_COPIAS = 'faro:';
const ALTERACION = '\n/* faro-ensayo-alterado */\n';
const ENTRADAS = ['estilos/base.css'];
const SECCION = 'biblioteca.html';
const DESCARTADA = 'accesibilidad.html';
const SIN_CONEXION = 'sin-conexion.html';
const TEXTO_SIN_CONEXION = 'Recurso no disponible sin conexión.';
const HUELLA_SIN_CONEXION = createHash('sha256').update(TEXTO_SIN_CONEXION).digest('hex');
const FOTO = 'imagenes/fotografias/faro-penmon-800.webp';
const FOTO_GRANDE = 'imagenes/fotografias/faro-penmon.webp';
const SERVICIO = 'web/service-worker.js';
const NO_DISPONIBLE = 503;
const TEXTOS_DEL_ESTADO = { es: INSTALACION_ES, ca: INSTALACION_CA };
const TEXTO_ANTERIOR_DE_LA_SECCION = 'Sección no disponible';
const VISTA_DE_LA_FOTO = { width: 760, height: 900 };
const opcionesDelContexto = (caso) => (caso === 'foto-no-pedida' ? { viewport: VISTA_DE_LA_FOTO } : {});
const INTERVALO_MS = 100;

const MUTANTES = {
  'sin-comprobar': [
    'const huella = HUELLAS_DE_LA_COPIA.get(clave);\n  if (!guardada || huella === void 0) {',
    'const huella = HUELLAS_DE_LA_COPIA.get(clave);\n  if (!guardada || huella === void 0 || true) {',
  ],
  'sin-reducida': ['const reducida = REDUCIDAS.get(clave);', 'const reducida = void 0;'],
  'paquete-sin-cerrojo': [
    'completo = await navigator.locks.request(COPIA_DEL_PAQUETE, () => llenarCopiaDelPaquete(revisarAhora)).catch(',
    'completo = await llenarCopiaDelPaquete(revisarAhora).catch(',
  ],
  'paquete-sin-soltar': [
    'completo = await navigator.locks.request(COPIA_DEL_PAQUETE, () => llenarCopiaDelPaquete(revisarAhora)).catch(',
    'completo = await navigator.locks.request(COPIA_DEL_PAQUETE, () => llenarCopiaDelPaquete(revisarAhora).then(() => new Promise(() => {}))).catch(',
  ],
  'fallo-provocado': [
    'respuesta = await pedirALaRed(evento.request, modo ? { cache: modo } : void 0);',
    'respuesta = await pedirALaRed(evento.request, modo ? { cache: modo } : void 0).then(() => {\n      throw new TypeError("Fallo del programa provocado por el ensayo");\n    });',
  ],
  'sin-conexion-200': [
    'return new Response("Recurso no disponible sin conexión.", {\n    status: 503,',
    'return new Response("Recurso no disponible sin conexión.", {\n    status: 200,',
  ],
  'cualquier-typeerror': [
    'return typeof error === "object" && error !== null && FALLOS_ESPERADOS.has(nombreDelError(error));',
    'return typeof error === "object" && error !== null && (FALLOS_ESPERADOS.has(nombreDelError(error)) || nombreDelError(error) === "TypeError");',
  ],
};
const FALLO_PROVOCADO = 'fallo-provocado';
const DATOS_DEL_PAQUETE = /^web\/paquete\/[0-9a-f]{16}\/(?!manifiesto\.json$)[a-z0-9-]+\.json$/u;
const DEJA_PASAR_DEL_PAQUETE = 10;
const OTRO_SERVICIO = '\n// faro-ensayo-servicio-que-espera\n';
const TERMINA_MS = 30_000;
const CASOS_DEL_PAQUETE = new Set(['paquete-dos-servicios', 'paquete-pestana-cerrada']);

const CASOS = [
  'entrada',
  'seccion',
  'sin-conexion',
  'foto-y-seccion',
  'foto-no-pedida',
  'paquete-dos-servicios',
  'paquete-pestana-cerrada',
  'fallo-del-programa',
];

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

function conMutantes(artefacto, nombres) {
  return nombres.reduce(conMutante, artefacto);
}

function conElPaqueteRetenido(artefacto, estado) {
  const leer = (pedida) => {
    const bytes = artefacto.leer(pedida);
    if (pedida === SERVICIO && estado.otro) {
      return Buffer.concat([bytes, Buffer.from(OTRO_SERVICIO)]);
    }
    if (!estado.retener || !DATOS_DEL_PAQUETE.test(pedida)) {
      return bytes;
    }
    if (estado.servidos.length < DEJA_PASAR_DEL_PAQUETE) {
      estado.servidos.push(pedida);
      return bytes;
    }
    estado.retenidos.push(pedida);
    estado.alRetener();
    return new ReadableStream({ start: (controlador) => void estado.controladores.push({ controlador, bytes }) });
  };
  return { ...artefacto, leer };
}

function retenido() {
  const pausado = Promise.withResolvers();
  return { retener: true, servidos: [], retenidos: [], controladores: [], alRetener: pausado.resolve, pausado };
}

function soltar(estado) {
  estado.retener = false;
  for (const { controlador, bytes } of estado.controladores.splice(0)) {
    controlador.enqueue(new Uint8Array(bytes));
    controlador.close();
  }
}

function cortar(estado) {
  estado.retener = false;
  for (const { controlador } of estado.controladores.splice(0)) {
    controlador.error(new Error('Conexión cortada por el ensayo'));
  }
}

function artefactoDelCaso(original, caso, mutantes, estado) {
  const nombres = caso === 'fallo-del-programa' ? [FALLO_PROVOCADO, ...mutantes] : mutantes;
  const mutado = conMutantes(original, nombres);
  return comoInstalacionPublica(CASOS_DEL_PAQUETE.has(caso) ? conElPaqueteRetenido(mutado, estado) : mutado);
}

function conMutante(artefacto, nombre) {
  const [original, sustituto] = MUTANTES[nombre] ?? [];
  assert.ok(original, `Mutantes: ${Object.keys(MUTANTES).join(', ')}`);
  const fuente = artefacto.leer(SERVICIO).toString('utf8');
  assert.equal(fuente.split(original).length - 1, 1, `${nombre}: el texto aparece una sola vez en el service worker`);
  const mutado = Buffer.from(fuente.replace(original, sustituto));
  return { ...artefacto, leer: (ruta) => (ruta === SERVICIO ? mutado : artefacto.leer(ruta)) };
}

function alterarEnLaCopia(pagina, archivos) {
  return pagina.evaluate(
    async ({ prefijo, archivos, texto }) => {
      const base = new URL('./', location.href).href;
      const nombre = (await caches.keys()).find(
        (n) => n.startsWith(`${prefijo}${base}:`) && !n.endsWith(':provisional') && !n.endsWith(':reparacion'),
      );
      const copia = await caches.open(nombre);
      const alterados = [];
      for (const archivo of archivos) {
        const direccion = new URL(archivo, base).href;
        const guardada = await copia.match(direccion);
        if (guardada) {
          await copia.put(direccion, new Response(`${await guardada.text()}${texto}`, { headers: guardada.headers }));
          alterados.push(archivo);
        }
      }
      return alterados;
    },
    { prefijo: PREFIJO_DE_LAS_COPIAS, archivos, texto: ALTERACION },
  );
}

function huellasEnLaCopia(pagina, archivos) {
  return pagina.evaluate(
    async ({ prefijo, archivos }) => {
      const HEXADECIMAL = 16;
      const DIGITOS = 2;
      const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(HEXADECIMAL).padStart(DIGITOS, '0')).join('');
      const base = new URL('./', location.href).href;
      const nombre = (await caches.keys()).find(
        (n) => n.startsWith(`${prefijo}${base}:`) && !n.endsWith(':provisional') && !n.endsWith(':reparacion'),
      );
      const copia = await caches.open(nombre);
      const salida = {};
      for (const archivo of archivos) {
        const guardada = await copia.match(new URL(archivo, base).href);
        salida[archivo] = guardada ? hex(await crypto.subtle.digest('SHA-256', await guardada.arrayBuffer())) : null;
      }
      return salida;
    },
    { prefijo: PREFIJO_DE_LAS_COPIAS, archivos },
  );
}

function pedir(pagina, archivos) {
  return pagina.evaluate(
    async ({ archivos, texto }) => {
      const HEXADECIMAL = 16;
      const DIGITOS = 2;
      const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(HEXADECIMAL).padStart(DIGITOS, '0')).join('');
      const salida = {};
      for (const archivo of archivos) {
        try {
          const r = await fetch(archivo);
          const bytes = await r.arrayBuffer();
          salida[archivo] = {
            estado: r.status,
            huella: hex(await crypto.subtle.digest('SHA-256', bytes)),
            alterado: new TextDecoder().decode(bytes).includes(texto.trim()),
          };
        } catch (error) {
          salida[archivo] = { estado: 'error', error: String(error) };
        }
      }
      return salida;
    },
    { archivos, texto: ALTERACION },
  );
}

async function navegar(pagina, url) {
  const respuesta = await pagina.goto(url).catch((error) => ({ error: String(error) }));
  if (respuesta?.error) {
    return { estado: 'error', error: recortar(respuesta.error) };
  }
  const cuerpo = await respuesta.body();
  return {
    estado: respuesta.status(),
    huella: createHash('sha256').update(cuerpo).digest('hex'),
    alterado: cuerpo.toString('utf8').includes(ALTERACION.trim()),
    texto: recortar(cuerpo.toString('utf8')),
  };
}

async function listo(pagina, origen) {
  assert.equal((await pagina.goto(`${origen}/inicio.html`))?.status(), ESTADO_HTTP.correcto);
  await esperarServiceWorkerActivado(pagina);
  await pagina.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: PLAZO_MS });
}

async function sinRed(pagina, apagar, accion) {
  await pagina.context().setOffline(true);
  await apagar();
  return accion();
}

function laCopiaDelPaquete(pagina) {
  return pagina.evaluate(async () => {
    const copias = (await caches.keys()).filter((nombre) => nombre.startsWith('faro-paquete-'));
    const claves = copias.length === 1 ? await (await caches.open(copias[0])).keys() : [];
    const archivos = claves.map((clave) => new URL(clave.url).pathname.split('/').at(-1)).sort();
    return { copias, archivos, conManifiesto: archivos.includes('manifiesto.json') };
  });
}

function descargasDelPaquete(fixture) {
  const veces = {};
  for (const { ruta } of fixture.peticiones) {
    if (ruta.startsWith('/paquete/')) {
      veces[ruta] = (veces[ruta] ?? 0) + 1;
    }
  }
  return veces;
}

function anotarLosAvisos() {
  globalThis.__avisos = [];
  navigator.serviceWorker?.addEventListener('message', ({ data }) => void globalThis.__avisos.push(data));
}

const avisosDelPaquete = (pagina) =>
  pagina.evaluate(() => globalThis.__avisos.filter((aviso) => aviso?.type === 'ESTADO_DEL_PAQUETE'));

async function hastaQue(leer, comprobar, plazo = PLAZO_MS) {
  const limite = Date.now() + plazo;
  let valor = await leer();
  while (!comprobar(valor) && Date.now() < limite) {
    await esperar(INTERVALO_MS);
    valor = await leer();
  }
  return valor;
}

function anotarLasNavegaciones(pagina) {
  const navegaciones = [];
  pagina.on('framenavigated', (marco) => {
    if (marco === pagina.mainFrame()) {
      navegaciones.push(marco.url());
    }
  });
  return navegaciones;
}

function retirarDeLaCopia(pagina, archivos) {
  return pagina.evaluate(
    async ({ prefijo, archivos }) => {
      const base = new URL('./', location.href).href;
      const nombre = (await caches.keys()).find(
        (n) => n.startsWith(`${prefijo}${base}:`) && !n.endsWith(':provisional') && !n.endsWith(':reparacion'),
      );
      const copia = await caches.open(nombre);
      const salida = {};
      for (const archivo of archivos) {
        const direccion = new URL(archivo, base).href;
        const estaba = await copia.delete(direccion);
        salida[archivo] = { estaba, ausente: (await copia.match(direccion)) === undefined };
      }
      return salida;
    },
    { prefijo: PREFIJO_DE_LAS_COPIAS, archivos },
  );
}

function laFotografia(pagina) {
  return pagina.evaluate(async () => {
    const img = document.querySelector('img[src*="faro-penmon"]');
    if (!img) {
      return null;
    }
    await img.decode().catch(() => undefined);
    return { completa: img.complete, ancho: img.naturalWidth, actual: img.currentSrc };
  });
}

function retenerLaActivacion() {
  globalThis.__activacionesRetenidas = 0;
  if (typeof ServiceWorker === 'undefined') {
    return;
  }
  const enviar = ServiceWorker.prototype.postMessage;
  ServiceWorker.prototype.postMessage = function (mensaje, ...resto) {
    if (mensaje?.type === 'ACTIVATE_UPDATE') {
      globalThis.__activacionesRetenidas += 1;
      return undefined;
    }
    return enviar.call(this, mensaje, ...resto);
  };
}

const OBSERVAR = {
  async entrada(pagina, origen, { piezas, apagar }) {
    const archivos = [...ENTRADAS, piezas.entrada];
    const alterados = await alterarEnLaCopia(pagina, archivos);
    const conRed = await pedir(pagina, archivos);
    const recorrido = await navegar(pagina, `${origen}/recorrido.html`);
    await pagina.locator('#conversacion .rc-mensaje').first().waitFor({ timeout: PLAZO_MS });
    const reparada = await huellasEnLaCopia(pagina, archivos);
    const otraVez = await alterarEnLaCopia(pagina, archivos);
    const sinConexion = await sinRed(pagina, apagar, () => pedir(pagina, archivos));
    return { archivos, alterados, conRed, recorrido: recorrido.estado, reparada, otraVez, sinConexion };
  },
  async seccion(pagina, origen, { apagar }) {
    const primera = await navegar(pagina, `${origen}/${SECCION}`);
    const alterados = await alterarEnLaCopia(pagina, [SECCION]);
    const conRed = await navegar(pagina, `${origen}/${SECCION}`);
    const reparada = await huellasEnLaCopia(pagina, [SECCION]);
    await navegar(pagina, `${origen}/inicio.html`);
    const otraVez = await alterarEnLaCopia(pagina, [SECCION]);
    const sinConexion = await sinRed(pagina, apagar, () => navegar(pagina, `${origen}/${SECCION}`));
    return {
      primera: primera.estado,
      alterados,
      conRed,
      reparada,
      otraVez,
      sinConexion,
      inicio: `${origen}/inicio.html`,
    };
  },
  async 'sin-conexion'(pagina, origen, { apagar }) {
    const alterados = await alterarEnLaCopia(pagina, [SIN_CONEXION, DESCARTADA]);
    const sinConexion = await sinRed(pagina, apagar, () => navegar(pagina, `${origen}/${DESCARTADA}`));
    return { alterados, sinConexion, inicio: `${origen}/inicio.html` };
  },
  async 'foto-y-seccion'(pagina, origen, { apagar }) {
    const seccion = await navegar(pagina, `${origen}/${SECCION}`);
    await navegar(pagina, `${origen}/inicio.html`);
    await hastaQue(
      () => huellasEnLaCopia(pagina, [FOTO_GRANDE]),
      (huellas) => huellas[FOTO_GRANDE] !== null,
    );
    const enLaCopia = await huellasEnLaCopia(pagina, [FOTO, FOTO_GRANDE, SECCION]);
    const sinConexion = await sinRed(pagina, apagar, async () => {
      const retirada = (await retirarDeLaCopia(pagina, [FOTO_GRANDE]))[FOTO_GRANDE];
      const deLaSeccion = await navegar(pagina, `${origen}/${SECCION}`);
      const inicio = await navegar(pagina, `${origen}/inicio.html`);
      const pedidas = await pedir(pagina, [FOTO, FOTO_GRANDE]);
      const imagen = await laFotografia(pagina);
      return { retirada, seccion: deLaSeccion, inicio: inicio.estado, pedidas, imagen };
    });
    return { seccion: seccion.estado, enLaCopia, sinConexion };
  },
  async 'foto-no-pedida'(pagina, origen, { apagar }) {
    return sinRed(pagina, apagar, async () => {
      const retiradas = await retirarDeLaCopia(pagina, [FOTO, FOTO_GRANDE]);
      const pedidas = await pedir(pagina, [FOTO, FOTO_GRANDE]);
      const inicio = await navegar(pagina, `${origen}/inicio.html`);
      return { retiradas, pedidas, inicio: inicio.estado, imagen: await laFotografia(pagina) };
    });
  },
  async 'paquete-dos-servicios'(pagina, _origen, { estado, fixture }) {
    const navegaciones = anotarLasNavegaciones(pagina);
    const pausada = await Promise.race([
      estado.pausado.promise.then(() => true),
      esperar(PLAZO_MS, false, { ref: false }),
    ]);
    estado.otro = true;
    const servicios = await pagina.evaluate(
      async ({ plazo, intervalo }) => {
        const registro = await navigator.serviceWorker.getRegistration();
        await registro.update();
        const limite = Date.now() + plazo;
        while (!registro.waiting && Date.now() < limite) {
          await new Promise((ok) => setTimeout(ok, intervalo));
        }
        const antes = { activo: Boolean(registro.active), espera: Boolean(registro.waiting) };
        registro.active?.postMessage({ type: 'PREPARAR_PAQUETE' });
        registro.waiting?.postMessage({ type: 'PREPARAR_PAQUETE' });
        return antes;
      },
      { plazo: PLAZO_MS, intervalo: INTERVALO_MS },
    );
    const aMedias = await laCopiaDelPaquete(pagina);
    soltar(estado);
    const avisos = await hastaQue(
      () => avisosDelPaquete(pagina).catch(() => []),
      (lista) => lista.length >= 2,
    );
    const copia = await laCopiaDelPaquete(pagina);
    const sigueEsperando = await pagina.evaluate(async () =>
      Boolean((await navigator.serviceWorker.getRegistration()).waiting),
    );
    const activacionesRetenidas = await pagina.evaluate(() => globalThis.__activacionesRetenidas);
    return {
      navegaciones,
      activacionesRetenidas,
      pausada,
      retenidos: estado.retenidos.length,
      servicios,
      sigueEsperando,
      aMedias,
      avisos,
      copia,
      descargas: descargasDelPaquete(fixture),
    };
  },
  async 'paquete-pestana-cerrada'(pagina, origen, { estado }) {
    const pausada = await Promise.race([
      estado.pausado.promise.then(() => true),
      esperar(PLAZO_MS, false, { ref: false }),
    ]);
    const contexto = pagina.context();
    const aMedias = await laCopiaDelPaquete(pagina);
    await pagina.close();
    cortar(estado);
    const siguiente = await contexto.newPage();
    assert.equal((await siguiente.goto(`${origen}/inicio.html`))?.status(), ESTADO_HTTP.correcto);
    const avisos = await hastaQue(
      () => avisosDelPaquete(siguiente),
      (lista) => lista.some((aviso) => aviso.completo === true),
      TERMINA_MS,
    );
    return { pausada, retenidos: estado.retenidos.length, aMedias, avisos, copia: await laCopiaDelPaquete(siguiente) };
  },
  async 'fallo-del-programa'(pagina, origen) {
    await pagina.evaluate(
      async ({ prefijo, archivos }) => {
        const base = new URL('./', location.href).href;
        const nombre = (await caches.keys()).find(
          (n) => n.startsWith(`${prefijo}${base}:`) && !n.endsWith(':provisional') && !n.endsWith(':reparacion'),
        );
        const copia = await caches.open(nombre);
        await Promise.all(archivos.map((archivo) => copia.delete(new URL(archivo, base).href)));
      },
      { prefijo: PREFIJO_DE_LAS_COPIAS, archivos: [ENTRADAS[0], DESCARTADA] },
    );
    const recurso = await pedir(pagina, [ENTRADAS[0]]);
    const navegacion = await navegar(pagina, `${origen}/${DESCARTADA}`);
    return { recurso: recurso[ENTRADAS[0]], navegacion };
  },
};

function comprobarUnaDescarga(r) {
  const rutas = Object.keys(r.descargas);
  assert.ok(
    rutas.some((ruta) => ruta.endsWith('/manifiesto.json')),
    'Se pide el manifiesto',
  );
  const repetidos = Object.entries(r.descargas).filter(([, veces]) => veces !== 1);
  assert.deepEqual(repetidos, [], 'Cada archivo del paquete se pide al servidor una sola vez');
}

function comprobarDosServicios(r) {
  assert.deepEqual(r.navegaciones, [], 'La página no navega durante el caso');
  assert.ok(r.pausada && r.retenidos > 0, 'El paquete se para a mitad');
  assert.deepEqual(r.servicios, { activo: true, espera: true }, 'Hay un service worker activo y otro que espera');
  assert.equal(r.sigueEsperando, true, 'El que espera no se ha activado durante el ensayo');
  assert.equal(r.aMedias.conManifiesto, false, 'Los dos lo piden con la copia a medias');
  assert.ok(r.avisos.length >= 2, `Los dos contestan: ${JSON.stringify(r.avisos)}`);
  assert.ok(
    r.avisos.every((aviso) => aviso.completo === true),
    `Los dos ven la copia completa: ${JSON.stringify(r.avisos)}`,
  );
  assert.equal(r.copia.conManifiesto, true, 'La copia se completa');
  comprobarUnaDescarga(r);
}

function comprobarPestanaCerrada(r) {
  assert.ok(r.pausada && r.retenidos > 0, 'El paquete se para a mitad');
  assert.equal(r.aMedias.conManifiesto, false, 'La pestaña se cierra con la copia a medias');
  assert.ok(
    r.avisos.some((aviso) => aviso.completo === true),
    `La siguiente preparación termina: ${JSON.stringify(r.avisos)}`,
  );
  assert.equal(r.copia.conManifiesto, true, 'La copia se completa');
}

function comprobarFalloDelPrograma(r, huellas, motor) {
  assert.equal(r.recurso.estado, 'error', `El recurso da un error de red: ${JSON.stringify(r.recurso)}`);
  if (motor === 'firefox') {
    assert.equal(r.navegacion.estado, ESTADO_HTTP.correcto, 'Firefox repite la navegación sin el service worker');
    assert.equal(r.navegacion.huella, huellas.get(DESCARTADA), 'La página llega de la red, no la de sin conexión');
    return;
  }
  assert.equal(r.navegacion.estado, 'error', `La navegación da un error de red: ${JSON.stringify(r.navegacion)}`);
}

function comprobarEntrada(r, huellas) {
  assert.deepEqual(r.alterados, r.archivos, 'Las entradas estaban en la copia y se alteraron');
  for (const archivo of r.archivos) {
    const ruta = archivo;
    assert.equal(r.conRed[ruta].estado, ESTADO_HTTP.correcto, `${ruta} con red: 200`);
    assert.equal(r.conRed[ruta].alterado, false, `${ruta} con red: nunca los bytes alterados`);
    assert.equal(r.conRed[ruta].huella, huellas.get(ruta), `${ruta} con red: los bytes de su huella`);
    assert.equal(r.reparada[ruta], huellas.get(ruta), `${ruta}: la copia queda reparada`);
    assert.notEqual(r.sinConexion[ruta].estado, ESTADO_HTTP.correcto, `${ruta} sin red: no se sirve lo alterado`);
    assert.equal(r.sinConexion[ruta].estado, NO_DISPONIBLE, `${ruta} sin red: 503`);
    assert.equal(r.sinConexion[ruta].alterado, false, `${ruta} sin red: nunca los bytes alterados`);
  }
  assert.equal(r.recorrido, ESTADO_HTTP.correcto, 'La página arranca');
}

function comprobarSeccion(r, huellas) {
  assert.equal(r.primera, ESTADO_HTTP.correcto, 'La sección se abre con red');
  assert.deepEqual(r.alterados, [SECCION], 'La sección estaba en la copia y se alteró');
  assert.equal(r.conRed.estado, ESTADO_HTTP.correcto, 'Con red, la sección se sirve');
  assert.equal(r.conRed.alterado, false, 'Con red, nunca los bytes alterados');
  assert.equal(r.conRed.huella, huellas.get(SECCION), 'Con red, los bytes de su huella');
  assert.equal(r.reparada[SECCION], huellas.get(SECCION), 'La copia de la sección queda reparada');
  assert.equal(r.sinConexion.alterado, false, 'Sin red, nunca los bytes alterados');
  assert.equal(r.sinConexion.estado, ESTADO_HTTP.correcto, 'Sin red, la sección alterada da la página de sin conexión');
  assert.ok(huellas.has(SIN_CONEXION), `${SIN_CONEXION} tiene huella en el catálogo`);
  assert.equal(
    r.sinConexion.huella,
    huellas.get(SIN_CONEXION),
    `Sin red, exactamente ${SIN_CONEXION} de la copia, con los bytes de su huella`,
  );
}

function comprobarSinConexion(r) {
  assert.deepEqual(r.alterados, [SIN_CONEXION, DESCARTADA], 'Las dos páginas estaban en la copia');
  assert.equal(r.sinConexion.estado, NO_DISPONIBLE, 'Sin red: 503');
  assert.equal(r.sinConexion.alterado, false, 'Sin red, nunca los bytes alterados de sin-conexion.html');
  comprobarPaginaDeEstado(r.sinConexion, r.inicio, 'sin-conexion');
}

const escaparComoLaPagina = (texto) => texto.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function comprobarPaginaDeEstado(respuesta, inicio, estado) {
  const esperada = paginasDelServicio()[estado].replaceAll(MARCADOR_DEL_INICIO, inicio);
  for (const [idioma, textos] of Object.entries(TEXTOS_DEL_ESTADO)) {
    const titulo = escaparComoLaPagina(textos['sin-conexion.titulo-principal']);
    const volver = escaparComoLaPagina(textos['sin-conexion.volver']);
    assert.ok(
      esperada.includes(`<section lang="${idioma}"><h1>${titulo}</h1>`),
      `${estado}: el título aprobado en ${idioma}`,
    );
    assert.ok(esperada.includes(`<a href="${inicio}">${volver}</a>`), `${estado}: el enlace aprobado en ${idioma}`);
  }
  for (const anterior of [ALTERACION.trim(), TEXTO_SIN_CONEXION, TEXTO_ANTERIOR_DE_LA_SECCION]) {
    assert.ok(!esperada.includes(anterior), `${estado}: la página de estado no lleva «${anterior}»`);
  }
  assert.equal(respuesta.alterado, false, `${estado}: sin los bytes alterados`);
  assert.equal(
    respuesta.huella,
    createHash('sha256').update(esperada).digest('hex'),
    `Sin red, exactamente la página de estado «${estado}» de esta construcción: ${respuesta.texto}`,
  );
}

function comprobarFotoYSeccion(r, huellas) {
  assert.equal(r.seccion, ESTADO_HTTP.correcto, 'La sección se abre con red');
  assert.equal(r.enLaCopia[SECCION], huellas.get(SECCION), 'La sección vista queda en la copia');
  assert.equal(r.enLaCopia[FOTO], huellas.get(FOTO), 'La fotografía de 800 px está en la copia, íntegra');
  assert.equal(r.enLaCopia[FOTO_GRANDE], huellas.get(FOTO_GRANDE), 'La grande vista con red está en la copia, íntegra');
  const { retirada, seccion, pedidas, imagen } = r.sinConexion;
  assert.equal(
    retirada.estaba && retirada.ausente,
    true,
    `La grande se retira de la copia: ${JSON.stringify(retirada)}`,
  );
  assert.equal(seccion.estado, ESTADO_HTTP.correcto, 'Sin red, la sección sale de la copia');
  assert.equal(seccion.huella, huellas.get(SECCION), 'Sin red, la sección con los bytes de su huella');
  assert.equal(pedidas[FOTO].estado, ESTADO_HTTP.correcto, 'Sin red, la foto de 800 px sale de la copia');
  assert.equal(pedidas[FOTO].huella, huellas.get(FOTO), 'Sin red, la foto de 800 px con los bytes de su huella');
  assert.equal(pedidas[FOTO_GRANDE].estado, ESTADO_HTTP.correcto, 'Sin red, la grande se sustituye');
  assert.equal(pedidas[FOTO_GRANDE].huella, huellas.get(FOTO), 'El sustituto es la de 800 px, íntegra');
  assert.notEqual(imagen, null, 'inicio.html tiene la fotografía');
  assert.ok(imagen.completa && imagen.ancho > 0, `La fotografía se pinta: ${JSON.stringify(imagen)}`);
}

function comprobarFotoNoPedida(r) {
  for (const archivo of [FOTO, FOTO_GRANDE]) {
    assert.equal(r.retiradas[archivo].ausente, true, `${archivo} no está en la copia`);
    assert.equal(r.pedidas[archivo].estado, NO_DISPONIBLE, `${archivo} sin red y sin pedirla: 503`);
    assert.equal(r.pedidas[archivo].huella, HUELLA_SIN_CONEXION, `${archivo}: el texto fijo de sin conexión`);
  }
  assert.equal(r.inicio, ESTADO_HTTP.correcto, 'La página se abre sin red');
  assert.notEqual(r.imagen, null, 'inicio.html tiene la fotografía, sin pintar');
}

const COMPROBAR = {
  entrada: comprobarEntrada,
  seccion: comprobarSeccion,
  'sin-conexion': comprobarSinConexion,
  'foto-y-seccion': comprobarFotoYSeccion,
  'foto-no-pedida': comprobarFotoNoPedida,
  'paquete-dos-servicios': comprobarDosServicios,
  'paquete-pestana-cerrada': comprobarPestanaCerrada,
  'fallo-del-programa': comprobarFalloDelPrograma,
};

const opciones = argumentos({ caso: { type: 'string', multiple: true }, mutante: { type: 'string', multiple: true } });
const ELEGIDOS = CASOS.filter((caso) => !opciones.caso || opciones.caso.includes(caso));
assert.ok(ELEGIDOS.length, `Casos: ${CASOS.join(', ')}`);
const MUTANTES_PEDIDOS = opciones.mutante ?? [];
const registro = { mutantes: MUTANTES_PEDIDOS };
after(() => {
  if (opciones.salida) {
    mkdirSync(opciones.salida, { recursive: true });
    writeFileSync(join(opciones.salida, 'copia-en-el-dispositivo.json'), `${JSON.stringify(registro, null, 1)}\n`);
  }
});

for (const { nombre, carpeta } of opciones.artefactos) {
  registro.construcciones = { ...registro.construcciones, [nombre]: construccionEnsayada(carpeta) };
  const { artefacto: original } = await servible(carpeta);
  const html = original.leer('web/recorrido.html').toString('utf8');
  const entrada = /<script type="module" src="([^"]+)" integrity="/u.exec(html)?.[1];
  assert.ok(entrada, 'La página del recorrido declara su entrada');
  const piezas = { entrada };
  const catalogo = valoresDelServicio(readFileSync(join(carpeta, SERVICIO), 'utf8')).CATALOGO;
  const huellas = new Map(listasDelCatalogo(catalogo).HUELLAS_DE_ARCHIVOS);
  for (const motor of opciones.motores) {
    test(`copia en el dispositivo en ${nombre} con ${motor}`, async (t) => {
      const sesion = await arrancar(motor);
      registro[`${nombre} · ${motor}`] = {};
      try {
        for (const caso of ELEGIDOS) {
          await t.test(caso, async () => {
            const estado = retenido();
            const fixture = await crearFixture(artefactoDelCaso(original, caso, MUTANTES_PEDIDOS, estado));
            const contexto = await contextoDelRecorrido(sesion.navegador, fixture.origen, opcionesDelContexto(caso));
            await contexto.addInitScript(anotarLosAvisos);
            if (caso === 'paquete-dos-servicios') {
              await contexto.addInitScript(retenerLaActivacion);
            }
            if (!CASOS_DEL_PAQUETE.has(caso)) {
              soltar(estado);
            }
            const consola = [];
            try {
              const pagina = await contexto.newPage();
              pagina.on('console', (m) => consola.push(recortar(`${m.type()}: ${m.text()}`)));
              for (const trabajador of contexto.serviceWorkers?.() ?? []) {
                trabajador.on?.('console', (m) => consola.push(recortar(`sw ${m.type()}: ${m.text()}`)));
              }
              contexto.on('serviceworker', (w) =>
                w.on?.('console', (m) => consola.push(recortar(`sw ${m.type()}: ${m.text()}`))),
              );
              await listo(pagina, fixture.origen);
              const r = await OBSERVAR[caso](pagina, fixture.origen, {
                piezas,
                apagar: fixture.apagar,
                estado,
                fixture,
              });
              r.consola = consola.filter((l) => /Faro:/u.test(l));
              registro[`${nombre} · ${motor}`][caso] = r;
              COMPROBAR[caso](r, huellas, motor);
            } finally {
              soltar(estado);
              await contexto.close();
              await fixture.cerrar().catch(() => undefined);
            }
          });
        }
      } finally {
        await sesion.cerrar();
      }
    });
  }
}
