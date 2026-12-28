import './idiomas.ts';
import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import type { CambioAbierta } from '../../src/encuesta/contrato-abierta.ts';
import type { crearClientePanel, EstadoClientePanel } from '../../web/administracion/cliente.js';
import { crearVistaEncuestaAbierta } from '../../web/administracion/vista-encuesta-abierta.js';
import { Elemento, instalar, pulsar } from '../web-informe-lectura/dom-doble.ts';

type Cliente = ReturnType<typeof crearClientePanel>;
const turno = () => new Promise<void>((listo) => setImmediate(listo));

function montar(t: TestContext) {
  let acepta = false;
  const confirmaciones: string[] = [];
  instalar(t, {
    window: Object.assign(new EventTarget(), {
      confirm: (mensaje: string) => {
        confirmaciones.push(mensaje);
        return acepta;
      },
    }),
  });
  const cuerpo = new Elemento('div');
  const piloto = new Elemento('section');
  cuerpo.append(piloto);
  const recuento = { respuestas: 0, preguntas: {} };
  const leido = { estado: 'activa', control: { habilitada: true, revision: 0 }, abierta: recuento };
  const cambios: CambioAbierta[] = [];
  const cliente = {
    consultarEncuestaAbierta: async () => leido,
    cambiarEncuestaAbierta: async (cambio: CambioAbierta) => {
      cambios.push(cambio);
      leido.control = {
        revision: leido.control.revision + 1,
        habilitada: cambio.accion === 'reiniciar' ? leido.control.habilitada : cambio.accion === 'reanudar',
      };
      return leido;
    },
  };
  const vista = crearVistaEncuestaAbierta(() => cliente as unknown as Cliente, piloto as unknown as HTMLElement);
  vista.mostrar({ estado: 'activa' } as EstadoClientePanel, false);
  return {
    cuerpo,
    confirmaciones,
    cambios,
    aceptar: () => {
      acepta = true;
    },
  };
}

test('el panel solo reinicia el agregado abierto tras confirmar y usa la revisión vigente', async (t) => {
  const { cuerpo, confirmaciones, cambios, aceptar } = montar(t);
  const botones = cuerpo.querySelectorAll('button');
  const consultar = botones[0];
  const reiniciar = botones[2];
  const interruptor = cuerpo.querySelector('#encuesta-abierta-visible');
  assert.ok(consultar && reiniciar && interruptor);
  const campo = interruptor as unknown as HTMLInputElement;
  assert.equal(campo.disabled, true);
  pulsar(consultar);
  await turno();
  assert.equal(campo.checked, true);
  assert.equal(campo.disabled, false);
  campo.checked = false;
  interruptor.dispatchEvent(new Event('change'));
  await turno();
  assert.deepEqual(cambios, [{ accion: 'pausar', revisionEsperada: 0 }]);
  assert.equal(campo.checked, false);
  pulsar(reiniciar);
  assert.match(confirmaciones[0] ?? '', /todos los recuentos de la encuesta abierta/u);
  assert.equal(cambios.length, 1);
  aceptar();
  pulsar(reiniciar);
  await turno();
  assert.deepEqual(cambios.at(-1), { accion: 'reiniciar', revisionEsperada: 1 });
  assert.equal(campo.checked, false);
  assert.match(cuerpo.textContent, /Los totales de la encuesta abierta se han puesto a cero/u);
});
