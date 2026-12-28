import './dom.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SeleccionFormacion } from '../../src/seleccion-formacion/contrato.ts';
import { cargarDiccionario } from '../../web/idiomas/cargar.js';
import { reescribirTextos } from '../../web/scripts/idioma.js';
import { crearPropuestaDeBloque } from '../../web/scripts/recorrido/propuesta-hoja.js';
import { fijarIdioma } from '../../web/scripts/textos.js';
import { type Nodo, prepararDom } from './dom.ts';
import { opcionSintetica } from './opcion-sintetica.ts';

await cargarDiccionario('es');
await cargarDiccionario('ca');
const TOTAL = 7;
function opcion(bloque: string, id: string) {
  const base = opcionSintetica(bloque, id);
  return { ...base, oferta: { ...base.oferta, titulo_programa: id } };
}
test('la elección sigue activa al cambiar de página y se confirma al continuar a competencias digitales', () => {
  prepararDom();
  fijarIdioma('es');
  const elecciones: (string | null)[] = [];
  const opciones = Array.from({ length: TOTAL }, (_, i) => opcion('ia', String(i)));
  const vista = crearPropuestaDeBloque(
    { opciones: { ia: opciones, digital: [opcion('digital', 'd')] } } as unknown as SeleccionFormacion,
    'ia',
    { anterior: null, elegida: null, alElegir: (id) => elecciones.push(id), alVolver: () => {} },
  );
  document.body.append(vista);
  const filas = vista.querySelectorAll<HTMLElement>('.rc-hoja-curso');
  const nav = vista.querySelector('.cursos-paginas');
  const estado = vista.querySelector('.rc-plan-seleccion');
  assert.ok(nav && filas[0] && filas[6]);
  assert.equal(filas[0].hidden, false);
  assert.equal(filas[6].hidden, true);
  const radios = vista.querySelectorAll('input');
  assert.ok(radios[6]);
  const pulsarPagina = (paso: string) => {
    const boton = nav.querySelector(`button[data-paso="${paso}"]`);
    assert.ok(boton);
    (boton as unknown as Nodo).dispatchEvent(new Event('click'));
  };
  assert.equal(nav.querySelector('button[aria-current="page"]')?.textContent, '1');
  pulsarPagina('siguiente');
  assert.equal(nav.querySelector('button[aria-current="page"]')?.textContent, '2');
  assert.equal(filas[0].hidden, true);
  assert.equal(filas[6].hidden, false);
  radios[6].checked = true;
  radios[6].dispatchEvent(new Event('change'));
  assert.match(estado?.textContent ?? '', /Curso elegido: 6/u);
  fijarIdioma('ca');
  reescribirTextos();
  assert.match(estado?.textContent ?? '', /Curs escollit: 6/u);
  assert.equal(nav.querySelector('button[data-paso="anterior"]')?.getAttribute('aria-label'), 'Pàgina anterior');
  pulsarPagina('anterior');
  (vista.querySelector('.rc-boton-principal') as unknown as Nodo).dispatchEvent(new Event('click'));
  assert.deepEqual(elecciones, ['6']);
});
