import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const guion = readFileSync(new URL('../../web/scripts/inicio-animacion.js', import.meta.url), 'utf8');
const PASO_MS = 1500;
type Tarjeta = { classList: { add: (clase: string) => void } };
type Cambio = (entradas: { target: Tarjeta; isIntersecting: boolean }[]) => void;

function preparar({ reducido = false, falla = false } = {}) {
  const clases = new Set(reducido ? [] : ['inicio-permitido']);
  const plazos: { callback: () => void; plazo: number }[] = [];
  const observadas = new Set<Tarjeta>();
  const reveladas: string[] = [];
  const tarjetas = ['01', '02', '03'].map((id) => ({ classList: { add: () => reveladas.push(id) } }));
  const fin = Promise.withResolvers<void>();
  let cambio: Cambio = () => assert.fail('Sin observador');
  class Observador {
    constructor(fn: Cambio) {
      cambio = fn;
    }
    observe(t: Tarjeta) {
      if (falla) {
        throw Error('Observación no disponible');
      }
      observadas.add(t);
    }
    unobserve(t: Tarjeta) {
      observadas.delete(t);
    }
    disconnect() {
      observadas.clear();
    }
  }
  const document = {
    documentElement: {
      classList: {
        contains: (x: string) => clases.has(x),
        add: (x: string) => clases.add(x),
        remove: (x: string) => clases.delete(x),
      },
    },
    querySelector: () => ({ getAnimations: () => [{ playState: 'running', finished: fin.promise }] }),
    querySelectorAll: () => tarjetas,
  };
  vm.runInNewContext(guion, {
    document,
    window: { IntersectionObserver: Observador },
    IntersectionObserver: Observador,
    performance: { now: () => 0 },
    setTimeout: (callback: () => void, plazo: number) => plazos.push({ callback, plazo }),
  });
  return {
    clases,
    tarjetas,
    observadas,
    plazos,
    reveladas,
    fin,
    entrar: () => cambio(tarjetas.map((target) => ({ target, isIntersecting: true }))),
  };
}

test('la cabecera de las tarjetas precede a la aparición consecutiva de 01, 02 y 03', async () => {
  const escena = preparar();
  assert.equal(escena.observadas.size, 0);
  escena.fin.resolve();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual([...escena.observadas], escena.tarjetas);
  escena.entrar();
  assert.deepEqual(
    escena.plazos.map(({ plazo }) => plazo),
    [0, PASO_MS, PASO_MS * 2],
  );
  for (const { callback } of escena.plazos) {
    callback();
  }
  assert.deepEqual(escena.reveladas, ['01', '02', '03']);
  assert.equal(escena.observadas.size, 0);
});

test('con movimiento reducido o si falla el observador, las tarjetas quedan visibles mediante CSS', async () => {
  for (const opciones of [{ reducido: true }, { falla: true }]) {
    const escena = preparar(opciones);
    escena.fin.resolve();
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.ok(!escena.clases.has('inicio-observar'));
    assert.equal(escena.observadas.size, 0);
  }
});
