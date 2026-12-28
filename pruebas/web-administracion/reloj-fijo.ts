import type { TestContext } from 'node:test';

export const AHORA_PRUEBAS = '2026-11-14T10:00:00Z';

export function fijarReloj(t: TestContext, instante: string = AHORA_PRUEBAS) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(instante) });
}
