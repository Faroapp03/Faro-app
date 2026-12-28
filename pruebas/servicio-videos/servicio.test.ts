// biome-ignore-all lint/style/noMagicNumbers: valores literales del protocolo y de las muestras de prueba.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { portadaConVideosHD } from '../../herramientas/web/rutas-medios.ts';
import { rutaFueraDeLaCopia } from '../../src/plataforma/politica-cache-web.ts';
import { huella } from '../../web/scripts/firmas/firmas.js';
import { comprobarLoServido } from '../../web/scripts/verificable/comprobacion.js';

const ROOT = new URL('../../', import.meta.url);
const catalogo = JSON.parse(await readFile(new URL('servicios/videos/medios.json', ROOT), 'utf8'));
const config = JSON.parse(await readFile(new URL('servicios/videos/wrangler.example.jsonc', ROOT), 'utf8'));
const html = await readFile(new URL('web/inicio.html', ROOT), 'utf8');
const VIDEOS = {
  es: 'videos/hd/17f0181ff5143c0d6640af445e95df56655fd96f07c954dca06df9645f2e3826.mp4',
  ca: 'videos/hd/0871fb8a2efbc7a7266ebc665b40a4bb3aba924b49aeb92600f5b002555a120d.mp4',
};
const RUTAS_HISTORICAS = [
  '/videos/hd/54b2f6f48c2f758a53858ea515c801b2a1eaac6288ef27f7a3b023f391d57c9f.mp4',
  '/videos/hd/ba4ae66e3a4babc27945b4d4485beba78c9e77199e1bec77a61b766e910e3765.mp4',
];
const compiled = await build({
  entryPoints: [fileURLToPath(new URL('servicios/videos/worker.mjs', ROOT))],
  bundle: true,
  format: 'esm',
  write: false,
});
const salida = compiled.outputFiles[0];
assert.ok(salida);
const worker = (await import(`data:text/javascript;base64,${Buffer.from(salida.text).toString('base64')}`)).default;
const rutas = Object.keys(catalogo);

test('vídeos HD usan rutas propias por huella y no sustituyen rutas firmadas', async () => {
  assert.deepEqual(rutas, [...RUTAS_HISTORICAS, ...Object.values(VIDEOS).map((ruta) => `/${ruta}`)]);
  assert.deepEqual(
    config.routes.map((x: { pattern: string }) => x.pattern),
    rutas.map((ruta) => `ejemplo.invalid${ruta}`),
  );
  for (const [ruta, medio] of Object.entries(catalogo) as [string, { key: string; sha256: string; bytes: number }][]) {
    assert.equal(ruta, `/videos/hd/${medio.sha256}.mp4`);
    assert.equal(medio.key, `presentacion/${medio.sha256}.mp4`);
    assert.ok(medio.bytes > 300_000_000);
    assert.ok(rutaFueraDeLaCopia(ruta.slice(1)));
  }
  for (const idioma of ['es', 'ca']) {
    assert.ok(!rutas.includes(`/videos/faro-presentacion-${idioma}.mp4`));
    assert.ok((await readFile(new URL(`web/videos/faro-presentacion-${idioma}.mp4`, ROOT))).length < 26_214_400);
    assert.match(await readFile(new URL(`web/videos/faro-presentacion-${idioma}.vtt`, ROOT), 'utf8'), /^WEBVTT/);
  }
  assert.match(html, /controls playsinline preload="none"/);
  assert.match(html, /href="videos\/faro-presentacion-es\.mp4"/);
  assert.match(html, /data-video-ca="videos\/faro-presentacion-ca\.mp4"/);
  assert.doesNotMatch(html, /videos\/hd\//);
  const oficial = portadaConVideosHD(html);
  assert.deepEqual(oficial.match(/videos\/hd\/[^'"\s]+\.mp4/g), Object.values(VIDEOS));
  assert.ok(oficial.includes(`href="${VIDEOS.es}"`));
  assert.ok(oficial.includes(`data-video-ca="${VIDEOS.ca}"`));
  assert.throws(() => portadaConVideosHD(oficial));
});

test('Faro verificable respeta sin_copia sin pedir los vídeos reservados', async () => {
  const ruta = 'videos/faro-presentacion-es.mp4';
  const original = new Uint8Array([1, 2, 3]);
  const manifest = new TextEncoder().encode(
    JSON.stringify({
      formato: 1,
      paquete: '0123456789abcdef',
      archivos: { [ruta]: huella(original) },
      sin_copia: [ruta],
    }),
  );
  const pedidas: string[] = [];
  const pedir = async (url: URL) => {
    pedidas.push(url.pathname);
    if (url.pathname === '/firmas/manifiesto.json') {
      return new Response(manifest);
    }
    return new Response(null, { status: 404 });
  };
  await comprobarLoServido({ raiz: new URL('https://faro.example/'), raices: [], pedir });
  assert.ok(!pedidas.includes(`/${ruta}`));
});

test('Worker atiende las rutas HD y conserva rangos y condicionales', async () => {
  const ruta = `/${VIDEOS.es}`;
  assert.ok(ruta);
  const medio = catalogo[ruta];
  const bytes = new Uint8Array(128).map((_, i) => i);
  const env = {
    VIDEOS: {
      head: async (key: string) => (key === medio.key ? { size: medio.bytes } : null),
      get: async (key: string, opt: { range?: { offset: number; length: number } }) =>
        key === medio.key
          ? {
              size: medio.bytes,
              body: new ReadableStream({
                start(c) {
                  const range = opt.range;
                  c.enqueue(range ? bytes.slice(range.offset, range.offset + range.length) : bytes);
                  c.close();
                },
              }),
            }
          : null,
    },
  };
  const pedir = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`https://faro.example${path}`, init), env);
  assert.equal((await pedir('/videos/faro-presentacion-es.mp4')).status, 404);
  assert.equal((await pedir(ruta, { method: 'POST' })).status, 405);
  const head = await pedir(ruta, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), String(medio.bytes));
  const parte = await pedir(ruta, { headers: { range: 'bytes=0-63' } });
  assert.equal(parte.status, 206);
  assert.equal(parte.headers.get('content-range'), `bytes 0-63/${medio.bytes}`);
  assert.deepEqual(new Uint8Array(await parte.arrayBuffer()), bytes.slice(0, 64));
  assert.equal((await pedir(ruta, { headers: { range: `bytes=${medio.bytes}-` } })).status, 416);
  assert.equal((await pedir(ruta, { headers: { 'if-none-match': head.headers.get('etag') } })).status, 304);
  assert.equal(
    (await worker.fetch(new Request(`https://faro.example${ruta}`), { VIDEOS: { get: async () => null } })).status,
    503,
  );
});

// biome-ignore lint/complexity/noExcessiveLinesPerFunction: el doble de DOM mantiene visible toda la secuencia de reproducción.
test('la portada abre el mismo AAC que el enlace directo y carga los subtítulos del idioma', async () => {
  const { runInNewContext } = await import('node:vm');
  const acciones: Record<string, (evento: { button: number; ctrlKey?: boolean; preventDefault(): void }) => void> = {};
  const pista: Record<string, string> = {};
  let rechazo: string | null = null;
  const fuentes: string[] = [];
  const video = {
    get src() {
      return fuentes.at(-1);
    },
    set src(ruta: string | undefined) {
      assert.ok(ruta);
      fuentes.push(ruta);
    },
    pistas: [] as object[],
    replaceChildren(track: object) {
      this.pistas = [track];
    },
    play() {
      const nombre = rechazo;
      rechazo = null;
      return nombre ? Promise.reject(new DOMException(nombre, nombre)) : Promise.resolve();
    },
    pause() {},
  };
  const cerrar = { addEventListener() {} };
  const dialogo = {
    open: false,
    querySelector(selector: string) {
      return selector === 'video' ? video : cerrar;
    },
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    },
    addEventListener() {},
  };
  const enlace = {
    href: VIDEOS.es,
    dataset: { videoCa: VIDEOS.ca },
    addEventListener(
      tipo: string,
      fn: (evento: { button: number; ctrlKey?: boolean; preventDefault(): void }) => void,
    ) {
      acciones[tipo] = fn;
    },
  };
  const document = {
    querySelector(selector: string) {
      return selector === '.apertura-video' ? enlace : dialogo;
    },
    createElement() {
      return pista;
    },
  };
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('web/scripts/inicio-video.js', ROOT))],
    bundle: true,
    format: 'iife',
    write: false,
    plugins: [
      {
        name: 'idioma',
        setup(b) {
          b.onResolve({ filter: /\.\/(textos|idioma|sitio)\.js$/ }, (args) => ({
            path: args.path,
            namespace: 'falso',
          }));
          b.onLoad({ filter: /.*/, namespace: 'falso' }, ({ path }) => {
            const fuentes: Record<string, string> = {
              './textos.js': 'export const idiomaActual = () => globalThis.simulacion.idioma',
              './idioma.js': 'export const alCambiarIdioma = (fn) => { globalThis.simulacion.alCambiar = fn }',
            };
            return { contents: fuentes[path] ?? '', loader: 'js' };
          });
        },
      },
    ],
  });
  const salida = bundle.outputFiles[0];
  assert.ok(salida);
  const simulacion: { idioma: string; alCambiar?: () => void } = { idioma: 'ca' };
  runInNewContext(salida.text, { document, DOMException, simulacion });
  assert.equal(enlace.href, VIDEOS.ca);
  assert.deepEqual(fuentes, []);
  assert.ok(simulacion.alCambiar);
  simulacion.idioma = 'es';
  simulacion.alCambiar();
  assert.equal(enlace.href, VIDEOS.es);
  simulacion.idioma = 'ca';
  simulacion.alCambiar();
  assert.equal(enlace.href, VIDEOS.ca);
  assert.ok(acciones.click);
  let impedido = false;
  acciones.click({
    button: 1,
    preventDefault() {
      impedido = true;
    },
  });
  assert.equal(impedido, false, 'abrir en otra pestaña conserva el comportamiento nativo');
  acciones.click({
    button: 0,
    ctrlKey: true,
    preventDefault() {
      impedido = true;
    },
  });
  assert.equal(impedido, false, 'clic modificado conserva el comportamiento nativo');
  acciones.click({
    button: 0,
    preventDefault() {
      impedido = true;
    },
  });
  assert.equal(impedido, true);
  assert.equal(dialogo.open, true);
  assert.equal(video.src, enlace.href);
  assert.equal(pista.src, 'videos/faro-presentacion-ca.vtt');
  assert.equal(pista.srclang, 'ca');
  assert.deepEqual(video.pistas, [pista]);
  for (const error of ['AbortError', 'NotAllowedError', 'NotSupportedError']) {
    rechazo = error;
    const cantidadDeCargas: number = fuentes.length;
    dialogo.close();
    acciones.click({ button: 0, preventDefault() {} });
    await Promise.resolve();
    assert.deepEqual(fuentes.slice(cantidadDeCargas), [VIDEOS.ca], error);
  }
  simulacion.idioma = 'es';
  simulacion.alCambiar();
  dialogo.close();
  acciones.click({ button: 0, preventDefault() {} });
  assert.equal(video.src, enlace.href);
  assert.equal(pista.src, 'videos/faro-presentacion-es.vtt');
  assert.equal(pista.srclang, 'es');

  const enlaceSinDialogo = {
    href: 'videos/faro-presentacion-es.mp4',
    dataset: { videoCa: 'videos/faro-presentacion-ca.mp4' },
  };
  const idiomaSinDialogo: { idioma: string; alCambiar?: () => void } = { idioma: 'ca' };
  const documentoSinDialogo = {
    querySelector: (selector: string) => (selector === '.apertura-video' ? enlaceSinDialogo : null),
  };
  runInNewContext(salida.text, { document: documentoSinDialogo, DOMException, simulacion: idiomaSinDialogo });
  assert.equal(enlaceSinDialogo.href, 'videos/faro-presentacion-ca.mp4');
  idiomaSinDialogo.idioma = 'es';
  assert.ok(idiomaSinDialogo.alCambiar);
  idiomaSinDialogo.alCambiar();
  assert.equal(enlaceSinDialogo.href, 'videos/faro-presentacion-es.mp4');
});
