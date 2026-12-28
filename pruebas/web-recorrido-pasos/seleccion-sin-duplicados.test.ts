import './aislar.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cargarDiccionario } from '../../web/idiomas/cargar.js';
import { fijarIdioma } from '../../web/scripts/textos.js';
import { type Nodo, prepararDom } from './dom.ts';

await cargarDiccionario('es');
const modelo = await import('../../web/scripts/recorrido/estado.js');
const fila = await import('../../web/scripts/recorrido/fila-tarea.js');

test('una referencia anterior se conserva hasta que se edita su tarea, sin alterar las demás', () => {
  prepararDom();
  modelo.reiniciarEstado();
  fijarIdioma('es');
  const ocupada = modelo.nuevaTarea('Conducir', '8331-1');
  const propia = modelo.nuevaTarea('Atender viajeros', '8331-2');
  modelo.estado.tareas.push(ocupada, propia);
  let cambios = 0;
  const nodo = fila.crearFilaDeTarea(propia, 1, {
    alQuitar: () => {},
    alSoltarReferencia: () => {
      cambios += 1;
    },
  }) as unknown as Nodo;
  assert.equal(nodo.querySelector('select'), null);
  assert.equal(propia.oficial, '8331-2');
  const campo = nodo.querySelector('input[type="text"]') as Nodo;
  campo.value = 'Atender consultas';
  campo.dispatchEvent(new Event('input'));
  campo.dispatchEvent(new Event('change'));
  assert.equal(propia.oficial, null);
  assert.equal(propia.emparejadaPara, null);
  assert.equal(cambios, 1);
  assert.equal(modelo.quienCuenta('8331-1', propia), ocupada);
});
