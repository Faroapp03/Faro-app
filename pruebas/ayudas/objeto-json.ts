import assert from 'node:assert/strict';
import { esObjeto } from '../../src/comun/json.ts';

export function objeto(valor: unknown): Record<string, unknown> {
  assert.ok(esObjeto(valor));
  return valor;
}
