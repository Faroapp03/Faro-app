import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { parseDocument } from 'yaml';

const doc = parseDocument(readFileSync(new URL('../../.github/workflows/actualizar.yml', import.meta.url), 'utf8'));
assert.deepEqual(doc.errors, []);
const workflow = doc.toJS({ maxAliasCount: 1000 });
const nombres = ['candidato', 'activacion', 'aviso'] as const;
const INICIO_EXPRESION = 3;
const FIN_EXPRESION = -2;
const PLAZO_PRUEBA_MS = 100;
function contexto(ref: string, run = '1', ensayo = 'ninguno', resultado = 'success') {
  return {
    github: { ref, run_attempt: run },
    inputs: { ensayo },
    vars: { FARO_ACTIVACION_AUTOMATICA: 'si' },
    needs: { candidato: { result: resultado, outputs: { resultado_ciclo: 'validado' } } },
    always: () => true,
    cancelled: () => false,
  };
}
function habilitado(nombre: (typeof nombres)[number], datos: ReturnType<typeof contexto>): boolean {
  const expresion = workflow.jobs[nombre].if as string;
  assert.match(expresion, /^\$\{\{[\s\S]*\}\}$/);
  return Boolean(
    runInNewContext(expresion.slice(INICIO_EXPRESION, FIN_EXPRESION), datos, { timeout: PLAZO_PRUEBA_MS }),
  );
}

test('una rama o etiqueta ajena no inicia ningún job, incluso en reintentos', () => {
  const refs = ['refs/heads/otra', 'refs/heads/main-copia', 'refs/tags/main', 'refs/tags/v1.0.0', ''];
  const casos = refs.flatMap((ref) =>
    ['1', '2'].flatMap((run) =>
      ['ninguno', 'preparar', 'simular', ''].flatMap((ensayo) =>
        ['success', 'skipped'].map((resultado) => contexto(ref, run, ensayo, resultado)),
      ),
    ),
  );
  for (const caso of casos) {
    for (const nombre of nombres) {
      assert.equal(habilitado(nombre, caso), false);
    }
  }
});

test('main conserva producción, ensayo y reintento parcial de activación', () => {
  const ref = 'refs/heads/main';
  for (const nombre of nombres) {
    assert.equal(habilitado(nombre, contexto(ref)), true);
  }
  assert.equal(habilitado('candidato', contexto(ref, '2', 'ninguno', 'skipped')), false);
  assert.equal(habilitado('activacion', contexto(ref, '2', 'ninguno', 'skipped')), true);
  assert.equal(habilitado('aviso', contexto(ref, '2', 'ninguno', 'skipped')), true);
  assert.equal(habilitado('candidato', contexto(ref, '1', 'simular')), true);
  assert.equal(habilitado('activacion', contexto(ref, '1', 'simular')), false);
  assert.equal(habilitado('aviso', contexto(ref, '1', 'simular')), false);
});
