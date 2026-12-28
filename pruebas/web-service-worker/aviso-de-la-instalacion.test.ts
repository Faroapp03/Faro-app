import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import {
  ErrorFaro,
  esInstalacionQueNoCoincide,
  esMotorQueNoCoincide,
} from '../../web/scripts/recorrido/api/errores.js';
import { avisoDePreparacion } from '../web-recorrido-interfaz/aviso-de-preparacion.ts';
import { pedidas, responderTodas } from './cliente-que-espera-doble.ts';

const EVENTO = 'faro-instalacion-no-coincide';
const MARCA = 'instalacionNoCoincide';
const BASE_RECORRIDO = 'https://faro.example/recorrido.html';
const UN_MOMENTO_MS = 30;

registerHooks({
  resolve(spec, contexto, siguiente) {
    if (contexto.parentURL?.includes('/web/scripts/recorrido/') && spec === '../motor-local/cliente.js') {
      return { url: new URL('./cliente-que-espera-doble.ts', import.meta.url).href, shortCircuit: true };
    }
    return siguiente(spec, contexto);
  },
});
const dataset: Record<string, string> = {};
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: { baseURI: BASE_RECORRIDO, documentElement: { dataset } },
});
const ventana = new EventTarget();
const oyentes = new Set<unknown>();
Object.assign(globalThis, {
  addEventListener: (tipo: string, oyente: EventListener, opciones?: AddEventListenerOptions) => {
    oyentes.add(oyente);
    ventana.addEventListener(tipo, oyente, opciones);
  },
  removeEventListener: (tipo: string, oyente: EventListener) => {
    oyentes.delete(oyente);
    ventana.removeEventListener(tipo, oyente);
  },
});
const { pedir } = await import('../../web/scripts/recorrido/motor.js');

function enUnMomento(promesa: Promise<unknown>): Promise<unknown> {
  return Promise.race([
    promesa.then(
      () => 'respondida',
      (error: unknown) => error,
    ),
    new Promise((listo) => setTimeout(() => listo('esperando'), UN_MOMENTO_MS)),
  ]);
}

function esElAviso(error: unknown): void {
  assert.ok(error instanceof ErrorFaro, `un ErrorFaro, no ${String(error)}`);
  assert.equal(error.codigo, 0);
  assert.deepEqual(error.explicacion, { clave: 'recorrido.error.instalacion-no-coincide', valores: {} });
  assert.equal(esInstalacionQueNoCoincide(error), true);
  assert.equal(esMotorQueNoCoincide(error), true, 'tampoco se reintenta ni se ofrece nada que use el motor');
}

test('sin la señal de la instalación, la petición espera al motor y no deja oyentes al acabar', async () => {
  const peticion = pedir('paso', {});
  assert.equal(await enUnMomento(peticion), 'esperando');
  responderTodas();
  assert.deepEqual(await peticion, {});
  assert.equal(oyentes.size, 0);
});

test('si la instalación no coincide mientras se espera, la petición falla en el acto con su aviso', async (t) => {
  const visible = await avisoDePreparacion(t, dataset);
  assert.equal(visible(), true);
  const peticion = pedir('paso', {});
  assert.equal(await enUnMomento(peticion), 'esperando');
  dataset[MARCA] = '';
  ventana.dispatchEvent(new Event(EVENTO));
  esElAviso(await enUnMomento(peticion));
  assert.equal(visible(), false, 'el aviso de que Faro se prepara ya no es verdad');
  assert.equal(oyentes.size, 0);
  responderTodas();
});

test('con la instalación ya marcada, la petición siguiente falla en el acto sin esperar', async () => {
  const antes = pedidas.length;
  esElAviso(await enUnMomento(pedir('paso', {})));
  assert.equal(pedidas.length, antes + 1, 'una sola petición');
  assert.equal(oyentes.size, 0);
  responderTodas();
});
