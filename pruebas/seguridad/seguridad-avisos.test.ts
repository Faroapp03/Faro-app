import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as avisos from '../../src/seguridad/avisos.ts';
import referencia from '../fixtures/avisos-referencia.json' with { type: 'json' };

test('cada aviso conserva su texto exacto y los límites se escriben con sus cifras', () => {
  assert.deepEqual(Object.keys(avisos).sort(), [...Object.keys(referencia), 'conPuntosDeMiles'].sort());
  const textos = Object.fromEntries(Object.entries(avisos).filter(([, valor]) => typeof valor === 'string'));
  assert.deepEqual(textos, referencia);
});
