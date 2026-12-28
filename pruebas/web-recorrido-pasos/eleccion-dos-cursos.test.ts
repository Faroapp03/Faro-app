import './dom.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { metadatosClasificados } from '../../src/catalogo-cursos/clasificacion.ts';
import type { OfertaCatalogo } from '../../src/catalogo-cursos/contrato.ts';
import type { SeleccionFormacion } from '../../src/seleccion-formacion/contrato.ts';
import { cargarDiccionario } from '../../web/idiomas/cargar.js';
import { cambiarIdioma } from '../../web/scripts/idioma.js';
import { avisoParaEleccion } from '../../web/scripts/recorrido/plan-formacion/vista-horarios.js';
import { crearPropuestaDeBloque } from '../../web/scripts/recorrido/propuesta-hoja.js';
import { fijarIdioma } from '../../web/scripts/textos.js';
import { planDePrueba } from '../fixtures/plan-formacion.ts';
import { type Nodo, prepararDom } from './dom.ts';
import { opcionSintetica as opcion } from './opcion-sintetica.ts';

await cargarDiccionario('es');
await cargarDiccionario('ca');
const sinAcciones = { anterior: null, elegida: null, alVolver: () => {}, alElegir: () => {} };
function entrada(vista: HTMLElement, nombre: string, valor: string) {
  const elegida = [...vista.querySelectorAll('input')].find((x) => x.name.endsWith(nombre) && x.value === valor);
  assert.ok(elegida, `Falta la opción ${valor} de ${nombre}`);
  return elegida;
}
function elegir(vista: HTMLElement, nombre: string, valor: string, marcada = true) {
  const curso = entrada(vista, nombre, valor);
  curso.checked = marcada;
  curso.dispatchEvent(new Event('change'));
}
const pulsar = (vista: HTMLElement) =>
  (vista.querySelector('.rc-boton-principal') as unknown as Nodo).dispatchEvent(new Event('click'));

test('un bloque sin ofertas permite continuar sin elegir y volver a revisar', () => {
  prepararDom();
  fijarIdioma('es');
  const llamadas: (string | null)[] = [];
  const vista = crearPropuestaDeBloque(
    { opciones: { ia: [], digital: [] } } as unknown as SeleccionFormacion,
    'digital',
    { ...sinAcciones, anterior: 'a', alElegir: (id) => llamadas.push(id) },
  );
  assert.match(vista.textContent ?? '', /No hay cursos de este grupo con tus condiciones/u);
  pulsar(vista);
  assert.deepEqual(llamadas, [null]);
});

test('la elección muestra los datos de la ficha de Cursos y deja las condiciones en «Ver detalles»', async () => {
  prepararDom();
  fijarIdioma('es');
  const conDatos = opcion('ia', 'a', {
    horas_publicadas: 4,
    modalidad: 'en-linea',
    idiomas_declarados: ['ca'],
    sincronia: 'asincrona',
    certificado_gratuito: true,
  });
  const sinDatos = opcion('digital', 'b');
  const vista = crearPropuestaDeBloque(
    { opciones: { ia: [conDatos, sinDatos], digital: [] } } as unknown as SeleccionFormacion,
    'ia',
    sinAcciones,
  );
  document.body.append(vista);
  const [primera, segunda] = [...vista.querySelectorAll('.rc-hoja-curso')];
  assert.ok(primera && segunda);
  assert.equal(primera.querySelector('.lecturas-ficha-fuente')?.textContent, 'Proveedor');
  const vistazo = () => primera.querySelector('.cursos-vistazo')?.textContent ?? '';
  assert.match(vistazo(), /Duración4 horasModalidadEn línea.*IdiomaCatalán/u);
  assert.equal(
    primera.querySelector('.cursos-titulo-publicado')?.getAttribute('lang'),
    'ca',
    'El título oficial se lee en su idioma',
  );
  const detalles = primera.querySelector<HTMLElement>('.rc-ficha-curso');
  const verDetalles = primera.querySelector('button.rc-curso-detalles');
  assert.ok(detalles && verDetalles);
  assert.equal(verDetalles.getAttribute('aria-controls'), detalles.id);
  assert.equal(detalles.hidden, true);
  verDetalles.dispatchEvent(new Event('click'));
  assert.equal(detalles.hidden, false);
  assert.equal(verDetalles.getAttribute('aria-expanded'), 'true');
  assert.match(detalles.textContent ?? '', /Ritmo: A tu ritmo/u);
  assert.match(primera.querySelector('.cursos-etiquetas')?.textContent ?? '', /Certificado gratuito/iu);
  assert.doesNotMatch(detalles.textContent ?? '', /Duración|Modalidad|Certificado/u);
  assert.match(segunda.querySelector('.cursos-vistazo')?.textContent ?? '', /DuraciónNo indicado.*IdiomaNo indicado/u);
  elegir(vista, '-ia', 'a');
  await cambiarIdioma('ca');
  assert.match(vistazo(), /Durada4 horesModalitatEn línia.*IdiomaCatalà/u);
  assert.equal(entrada(vista, '-ia', 'a').checked, true);
});

test('la elección muestra el nivel en el mismo sitio que Cursos en ambos idiomas', async () => {
  prepararDom();
  const catalogo = JSON.parse(
    readFileSync(new URL('../fixtures/catalogo-clasificacion-20261025.utf8', import.meta.url), 'utf8'),
  );
  const conocida = (catalogo.ofertas as OfertaCatalogo[]).find(
    (oferta) => metadatosClasificados(oferta).nivel.valor !== null,
  );
  assert.ok(conocida);
  fijarIdioma('es');
  const vista = crearPropuestaDeBloque(
    {
      opciones: { ia: [opcion('ia', 'a'), { ...opcion('ia', 'b'), oferta: conocida }], digital: [] },
    } as unknown as SeleccionFormacion,
    'ia',
    sinAcciones,
  );
  document.body.append(vista);
  const [sinNivel, conNivel] = [...vista.querySelectorAll('.rc-hoja-curso')];
  assert.ok(sinNivel && conNivel);
  assert.match(sinNivel.querySelector('.cursos-vistazo')?.textContent ?? '', /NivelPor confirmar/u);
  assert.equal(sinNivel.querySelector('.rc-ficha-curso .cursos-vistazo'), null);
  assert.match(conNivel.querySelector('.cursos-vistazo')?.textContent ?? '', /Nivel(Inicial|Intermedio|Avanzado)/u);
  await cambiarIdioma('ca');
  assert.match(sinNivel.querySelector('.cursos-vistazo')?.textContent ?? '', /NivellPer confirmar/u);
  assert.match(conNivel.querySelector('.cursos-vistazo')?.textContent ?? '', /Nivell(Inicial|Intermedi|Avançat)/u);
});

test('cada propuesta conserva identificadores propios cuando las anteriores siguen en el chat', () => {
  prepararDom();
  fijarIdioma('es');
  const seleccion = {
    opciones: { ia: [opcion('ia', 'a')], digital: [opcion('digital', 'b')] },
  } as unknown as SeleccionFormacion;
  const primera = crearPropuestaDeBloque(seleccion, 'ia', sinAcciones);
  const segunda = crearPropuestaDeBloque(seleccion, 'ia', sinAcciones);
  const a = [...primera.querySelectorAll('input')].map((i) => i.id);
  const b = [...segunda.querySelectorAll('input')].map((i) => i.id);
  assert.ok(a.every((id) => !b.includes(id)));
});

test('avisa de horarios solo si coinciden sesiones publicadas', () => {
  prepararDom();
  fijarIdioma('es');
  const calendario = {
    tipo: 'sesiones' as const,
    sesiones: [{ inicio: '2026-12-15T10:00:00+01:00', fin: '2026-12-15T11:00:00+01:00' }],
  };
  const horario = { calendario_formacion: calendario };
  const seleccion = {
    opciones: {
      ia: [opcion('ia', 'a', horario)],
      digital: [opcion('digital', 'b'), opcion('digital', 'c', horario)],
    },
  } as unknown as SeleccionFormacion;
  const plan = planDePrueba('es');
  const vista = crearPropuestaDeBloque(seleccion, 'digital', {
    ...sinAcciones,
    anterior: 'a',
    avisoHorarios: avisoParaEleccion(seleccion, (ia, digital) => ({ ...plan, elecciones: [ia, digital] })),
  });
  elegir(vista, '-digital', 'b');
  assert.equal(vista.querySelector('.rc-plan-horarios'), null);
  assert.equal(vista.querySelector<HTMLElement>('.rc-hoja-horarios')?.hidden, true);
  elegir(vista, '-digital', 'c');
  assert.match(vista.querySelector('.rc-plan-horarios')?.textContent ?? '', /Las clases coinciden/u);
  elegir(vista, '-digital', 'c', false);
  assert.equal(vista.querySelector('.rc-plan-horarios'), null);
});

test('los detalles de un curso dicen con frases lo que no consta de él', () => {
  prepararDom();
  fijarIdioma('es');
  const sinDatos = opcion('digital', 'b');
  const vista = crearPropuestaDeBloque(
    { opciones: { ia: [], digital: [sinDatos] } } as unknown as SeleccionFormacion,
    'digital',
    sinAcciones,
  );
  document.body.append(vista);
  const detalles = vista.querySelector('.rc-hoja-curso .rc-ficha-curso')?.textContent ?? '';
  assert.equal(vista.querySelector('.cursos-titulo-publicado')?.getAttribute('lang') ?? null, null);
  assert.match(detalles, /No consta si este curso pide registrarse\./u);
  assert.match(detalles, /No consta en qué idioma se imparte este curso\./u);
});

test('en el chat se puede continuar sin un curso de IA y desmarcar desde la propia ficha', () => {
  prepararDom();
  fijarIdioma('es');
  const selecciones: (string | null)[] = [];
  const vista = crearPropuestaDeBloque(
    { opciones: { ia: [opcion('ia', 'a'), opcion('ia', 'b')], digital: [] } } as unknown as SeleccionFormacion,
    'ia',
    { anterior: null, elegida: null, alElegir: (id) => selecciones.push(id), alVolver: () => {} },
  );
  const boton = vista.querySelector<HTMLButtonElement>('.rc-boton-principal');
  assert.equal(boton?.textContent, 'Continuar sin curso de IA');
  assert.equal(boton?.disabled, false);
  pulsar(vista);
  elegir(vista, '-ia', 'a');
  elegir(vista, '-ia', 'b');
  assert.equal(entrada(vista, '-ia', 'a').checked, false);
  assert.equal(boton?.textContent, 'Continuar a competencias digitales');
  pulsar(vista);
  elegir(vista, '-ia', 'b', false);
  assert.equal(boton?.textContent, 'Continuar sin curso de IA');
  pulsar(vista);
  assert.deepEqual(selecciones, [null, 'b', null]);
});
