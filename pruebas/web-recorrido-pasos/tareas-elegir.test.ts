import './aislar.ts';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { cargarDiccionario } from '../../web/idiomas/cargar.js';
import { estado, nuevaTarea, reiniciarEstado } from '../../web/scripts/recorrido/estado.js';
import { fijarIdioma, resolver } from '../../web/scripts/textos.js';
import { ficha, ocupacion } from '../web-recorrido-modelo/datos.ts';
import { buscar, pagina, prepararDom } from './dom.ts';
import { observadas, reiniciarInterfaz } from './interfaz-doble.ts';

const { iniciarPasoTareas, mostrarPasoTareas } = await import('../../web/scripts/recorrido/paso-tareas.js');
await cargarDiccionario('es');

const SIN_RETIRADAS = { retiradas: { cuantas: 0, de: '' } };

beforeEach(() => {
  prepararDom();
  reiniciarInterfaz();
  reiniciarEstado();
  estado.ocupacion = ocupacion();
  estado.grupos.principal = ficha();
  fijarIdioma('es');
});

test('«Añadir otra tarea» después de la primera abre el campo de la tarjeta y le da foco sin añadir mensajes', () => {
  const primera = nuevaTarea('Preparar pedidos');
  primera.tiempo = 'poco';
  estado.tareas.push(primera);
  mostrarPasoTareas(SIN_RETIRADAS);
  assert.equal(observadas.compositorVisible, false);
  assert.equal(buscar('form-tarea-nueva').hidden, true);
  iniciarPasoTareas();
  const mensajes = observadas.mensajes.length;
  buscar('boton-anadir').dispatchEvent(new Event('click'));
  assert.equal(observadas.compositorVisible, false);
  assert.equal(buscar('form-tarea-nueva').hidden, false);
  assert.equal(observadas.mensajes.length, mensajes);
  assert.equal(pagina.activeElement, buscar('texto-tarea-nueva'));
});

test('Faro presenta las tareas del grupo en el chat y el panel empieza por la lista', () => {
  mostrarPasoTareas(SIN_RETIRADAS);
  const mensajes = observadas.mensajes.map((parte) => resolver(parte)).join(' ');
  assert.match(mensajes, /Entendido.*Organización Internacional del Trabajo \(OIT\) para el grupo Grupo 8331/);
  assert.match(mensajes, /Marca las que haces y elige cuánto tiempo dedicas/);
  assert.equal(buscar('ocupacion-elegida').textContent, '');
  assert.equal(buscar('avisos-tareas').textContent, '');
  const lista = buscar('bloques-oficiales');
  assert.ok(lista.querySelector('legend')?.classList.contains('solo-lectores'));
  assert.ok(lista.querySelector('.rc-marcables'));
  assert.equal(lista.querySelector('.rc-nota'), null);
});

test('sin tareas oficiales, el campo para añadir la primera tarea queda abierto', () => {
  const sinOficiales = ficha();
  sinOficiales.tareas.length = 0;
  estado.grupos.principal = sinOficiales;
  mostrarPasoTareas(SIN_RETIRADAS);
  assert.equal(observadas.compositorVisible, false);
  assert.equal(buscar('form-tarea-nueva').hidden, false);
});
