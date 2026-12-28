// biome-ignore-all lint/style/noMagicNumbers: valores literales del protocolo y de las muestras de prueba.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Miniflare, convertV4MiniflareOptions } = require('miniflare');
const { build } = require('esbuild');
const path = require('node:path');
const catalogo = require('../../servicios/videos/medios.json');

test('workerd sirve los dos idiomas desde R2 con rangos sin interceptar las rutas firmadas', async () => {
  const rutas = Object.keys(catalogo);
  const catalogoPrueba = Object.fromEntries(
    rutas.map((ruta, i) => [ruta, { ...catalogo[ruta], bytes: 20, key: `prueba/${i}` }]),
  );
  const js = await build({
    entryPoints: [path.resolve(__dirname, '../../servicios/videos/worker.mjs')],
    format: 'esm',
    bundle: true,
    write: false,
    plugins: [
      {
        name: 'catalogo-prueba',
        setup(b) {
          b.onLoad({ filter: /medios\.json$/ }, () => ({ contents: JSON.stringify(catalogoPrueba), loader: 'json' }));
        },
      },
    ],
  });
  const local = new Miniflare(
    convertV4MiniflareOptions({
      host: '127.0.0.1',
      port: 0,
      compatibilityDate: '2026-10-01',
      modules: true,
      script: js.outputFiles[0].text,
      r2Buckets: ['VIDEOS'],
      outboundService: () => new Response(null, { status: 503 }),
    }),
  );
  try {
    const bucket = await local.getR2Bucket('VIDEOS');
    for (let i = 0; i < rutas.length; i++) {
      await bucket.put(`prueba/${i}`, '0123456789abcdefghij');
      const res = await local.dispatchFetch(`http://localhost${rutas[i]}`, { headers: { Range: 'bytes=3-7' } });
      assert.equal(res.status, 206);
      assert.equal(res.headers.get('content-range'), 'bytes 3-7/20');
      assert.equal(await res.text(), '34567');
      assert.equal(
        (await local.dispatchFetch(`http://localhost/videos/faro-presentacion-${i ? 'ca' : 'es'}.mp4`)).status,
        404,
      );
    }
  } finally {
    await local.dispose();
  }
});
