import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { omitirTablaCambra } from '../../scripts/cambra-privada.ts';

test('la omisión solo cubre tabla ausente fuera de Calidad', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'cambra-publica-'));
  const original = process.env.FARO_TABLA_REQUERIDA;
  try {
    delete process.env.FARO_TABLA_REQUERIDA;
    assert.equal(omitirTablaCambra(raiz), true);
    process.env.FARO_TABLA_REQUERIDA = 'si';
    assert.equal(omitirTablaCambra(raiz), false);
    delete process.env.FARO_TABLA_REQUERIDA;
    mkdirSync(join(raiz, 'datos'));
    writeFileSync(join(raiz, 'datos/cambra.json'), 'datos no válidos');
    assert.equal(omitirTablaCambra(raiz), false);
    const otra = mkdtempSync(join(tmpdir(), 'cambra-enlace-'));
    mkdirSync(join(otra, 'datos'));
    symlinkSync(join(otra, 'inexistente'), join(otra, 'datos/cambra.json'));
    assert.equal(omitirTablaCambra(otra), false);
  } finally {
    if (original === undefined) {
      delete process.env.FARO_TABLA_REQUERIDA;
    } else {
      process.env.FARO_TABLA_REQUERIDA = original;
    }
  }
});
