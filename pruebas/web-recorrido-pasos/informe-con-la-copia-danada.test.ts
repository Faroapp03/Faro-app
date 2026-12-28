import '../web-recorrido-integral/carga-recibido.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MotorQueNoCoincide } from '../../web/scripts/motor-local/cliente.js';
import { codificar, enlaceConCodigo } from '../../web/scripts/otro-dispositivo/formato.js';
import {
  ERROR_INSTALACION_QUE_NO_COINCIDE,
  ERROR_MOTOR_QUE_NO_COINCIDE,
  ErrorFaro,
} from '../../web/scripts/recorrido/api/errores.js';
import { traducible } from '../../web/scripts/textos.js';
import { Nodo, navegador, pagina } from '../web-controles/ayudas.js';
import { fijarMotor } from '../web-recorrido-integral/motor-doble.ts';

const PAGINA = 'https://faro.example/recorrido.html';
const RESULTADO = {
  idioma: 'es' as const,
  isco08: '7512',
  fecha: new Date().toISOString().slice(0, 10),
  tareas: [{ tareaOit: '7512-1', tiempo: 'algo' as const }],
  sinViajar: 0,
};

class Mensaje extends Nodo {
  prepend(...hijos: (Nodo | string)[]): void {
    this.append(...hijos);
  }
  scrollIntoView(): void {}
}
class Fila extends Nodo {
  replaceChildren(...hijos: Nodo[]): void {
    this.children = [];
    this.append(...hijos);
  }
}

function claves(nodo: Nodo): string[] {
  return [...(nodo.dataset.texto ? [nodo.dataset.texto] : []), ...nodo.children.flatMap(claves)];
}

async function abrirConElMotorQueFalla(t: Parameters<typeof pagina>[0], fallo: Error) {
  const dom = pagina(t);
  const conversacion = new Nodo();
  const sugerencias = new Fila();
  for (const [id, nodo] of [
    ['informe', new Nodo()],
    ['nota-idioma-informe', new Nodo()],
    ['conversacion', conversacion],
    ['sugerencias', sugerencias],
  ] as const) {
    dom.ids.set(id, nodo);
  }
  dom.document.createElement = () => new Mensaje();
  const salida = { direcciones: [] as string[], recargas: 0 };
  navegador(t, {
    navigator: {},
    SVGElement: Nodo,
    HTMLDialogElement: Nodo,
    HTMLLinkElement: Nodo,
    location: {
      href: PAGINA,
      hash: '',
      reload: () => {
        salida.recargas += 1;
      },
    },
    history: {
      state: null,
      replaceState: (_estado: unknown, _titulo: string, url: string) => salida.direcciones.push(url),
    },
  });
  fijarMotor(async () => {
    throw fallo;
  });
  const { abrirResultadoRecibido } = await import('../../web/scripts/recorrido/paso-informe.js');
  await abrirResultadoRecibido(codificar(RESULTADO), { alBorrar: () => {} });
  return { dicho: claves(conversacion), ofrecido: claves(sugerencias), sugerencias, salida };
}

test('con la copia del motor que no es de esta versión, el informe recibido ofrece «Reparar Faro»', async (t) => {
  const { dicho, ofrecido } = await abrirConElMotorQueFalla(
    t,
    new MotorQueNoCoincide('El archivo del motor del dispositivo no es el de esta versión.'),
  );
  assert.ok(dicho.includes(ERROR_MOTOR_QUE_NO_COINCIDE), `Faro lo explica: ${dicho}`);
  assert.ok(!dicho.includes('recorrido.pasar.fallo'), 'no con el fallo general de la transferencia');
  assert.deepEqual(ofrecido, ['recorrido.reparar']);
});

test('con la instalación que no coincide, su explicación y nada que ofrecer', async (t) => {
  const { dicho, ofrecido } = await abrirConElMotorQueFalla(
    t,
    new ErrorFaro(traducible(ERROR_INSTALACION_QUE_NO_COINCIDE), 0, {}),
  );
  assert.ok(dicho.includes(ERROR_INSTALACION_QUE_NO_COINCIDE), `Faro lo explica: ${dicho}`);
  assert.deepEqual(ofrecido, []);
});

test('al reparar desde el informe recibido, la página se vuelve a abrir con el mismo resultado', async (t) => {
  const { sugerencias, salida } = await abrirConElMotorQueFalla(
    t,
    new MotorQueNoCoincide('El archivo del motor del dispositivo no es el de esta versión.'),
  );
  sugerencias.children[0]?.dispatchEvent(new Event('click'));
  assert.deepEqual(
    salida.direcciones,
    [enlaceConCodigo(PAGINA, codificar(RESULTADO))],
    'con el resultado en su enlace',
  );
  assert.equal(salida.recargas, 1);
});
