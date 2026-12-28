import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const requerir = createRequire(import.meta.url);
const HTTP_CORRECTO = 200;
const SCRIPT = `export default { fetch() {
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fechas = ['2026-03-28T04:15:00Z', '2026-03-29T03:15:00Z', '2026-03-29T04:15:00Z', '2026-10-24T03:15:00Z', '2026-10-25T04:15:00Z'];
  return Response.json(fechas.map((s) => fmt.format(new Date(s))));
}}`;

test('workerd local admite Europe/Madrid en ambos cambios de hora', async () => {
  const { Miniflare, convertV4MiniflareOptions } = requerir('miniflare');
  const runtime = new Miniflare(
    convertV4MiniflareOptions({
      name: 'horario-prueba',
      rootPath: process.env.TMPDIR,
      modules: true,
      compatibilityDate: '2026-10-01',
      script: SCRIPT,
    }),
  );
  try {
    const respuesta = await runtime.dispatchFetch('http://localhost/');
    assert.equal(respuesta.status, HTTP_CORRECTO);
    assert.deepEqual(await respuesta.json(), ['05:15', '05:15', '06:15', '05:15', '05:15']);
  } finally {
    await runtime.dispose();
  }
});
