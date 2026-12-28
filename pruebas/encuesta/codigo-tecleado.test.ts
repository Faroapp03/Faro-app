import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codigoNuevo, leerCodigo } from '../../src/encuesta/codigos.ts';
import { FORMATO, normalizarCodigo } from '../../web/scripts/encuesta-codigo.js';

const CANONICO = 'PROF-0123-4567-89AB-CDEF-GHJK-MNPQ-1100';

test('la página y el servidor aceptan la misma forma canónica', () => {
  for (const tipo of ['participante', 'profesional'] as const) {
    const codigo = codigoNuevo(tipo);
    assert.match(codigo, FORMATO);
    assert.equal(normalizarCodigo(codigo), codigo);
  }
  assert.equal(leerCodigo(CANONICO).tipo, 'profesional');
});

test('lo tecleado se normaliza: prefijo, O y 0, I y L, minúsculas, espacios y guiones', () => {
  const casos: [string, string][] = [
    ['prof-0123-4567-89ab-cdef-ghjk-mnpq-1100', CANONICO],
    ['  PROF 0123 4567 89AB CDEF GHJK MNPQ 1100 ', CANONICO],
    ['PROF0123456789ABCDEFGHJKMNPQ1100', CANONICO],
    ['PROF--0123--4567-89AB-CDEF-GHJK-MNPQ-1100-', CANONICO],
    ['PR0F-0123-4567-89AB-CDEF-GHJK-MNPQ-1100', CANONICO],
    ['pr0f-O123-4567-89AB-CDEF-GHJK-MNPQ-ILOO', CANONICO],
    ['PROF-0123-4567-89AB-CDEF-GHJK-MNPQ-il00', CANONICO],
  ];
  for (const [tecleado, esperado] of casos) {
    const normalizado = normalizarCodigo(tecleado);
    assert.equal(normalizado, esperado, tecleado);
    assert.equal(leerCodigo(normalizado).codigo, esperado, tecleado);
  }
  assert.equal(normalizarCodigo('PART-ABCD'), 'PART-ABCD');
  assert.doesNotMatch(normalizarCodigo('PART-ABCD'), FORMATO);
  assert.doesNotMatch(normalizarCodigo('PART-UUUU-4567-89AB-CDEF-GHJK-MNPQ-1100'), FORMATO);
});
