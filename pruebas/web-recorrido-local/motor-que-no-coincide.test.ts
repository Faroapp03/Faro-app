import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { ErrorFaro } from '../../web/scripts/recorrido/api/errores.js';
import { avisoDePreparacion } from '../web-recorrido-interfaz/aviso-de-preparacion.ts';
import { fijarFallo, MotorQueNoCoincide, pedidas } from './cliente-del-motor-doble.ts';

registerHooks({
  resolve(spec, contexto, siguiente) {
    if (contexto.parentURL?.includes('/web/scripts/recorrido/') && spec === '../motor-local/cliente.js') {
      return { url: new URL('./cliente-del-motor-doble.ts', import.meta.url).href, shortCircuit: true };
    }
    return siguiente(spec, contexto);
  },
});
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: { baseURI: 'https://faro.example/recorrido.html' },
});
const { pedir } = await import('../../web/scripts/recorrido/motor.js');

async function motivo(promesa: Promise<unknown>): Promise<unknown> {
  return promesa.then(
    () => assert.fail('La petición tenía que fallar'),
    (error: unknown) => error,
  );
}

test('un fallo de paso del motor es MotorNoListo y la preparación sigue con su aviso', async (t) => {
  const visible = await avisoDePreparacion(t);
  fijarFallo(new TypeError('El motor del dispositivo no ha podido responder'));
  const error = await motivo(pedir('paso', {}));
  assert.ok(error instanceof Error);
  assert.equal(error.name, 'MotorNoListo');
  assert.equal(visible(), true);
});

test('si el motor no es el de esta versión, la petición falla con su explicación y la preparación se retira', async (t) => {
  const visible = await avisoDePreparacion(t);
  assert.equal(visible(), true);
  const antes = pedidas.length;
  fijarFallo(new MotorQueNoCoincide('El motor del dispositivo no es el de esta versión'));
  const error = await motivo(pedir('paso', {}));
  assert.ok(error instanceof ErrorFaro, `un ErrorFaro, no ${String(error)}`);
  assert.equal(error.codigo, 0);
  assert.deepEqual(error.explicacion, { clave: 'recorrido.error.motor-no-coincide', valores: {} });
  assert.equal(visible(), false, 'el aviso de que Faro se prepara ya no es verdad');
  assert.equal(pedidas.length, antes + 1, 'una sola petición');
  assert.equal(
    (await avisoDePreparacion(t))(),
    false,
    'un aviso nuevo tampoco se queda mientras la preparación está detenida',
  );
});
