import { planDePrueba } from '../fixtures/plan-formacion.ts';
import './aislar.ts';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { idiomaConOrigen } from '../../src/catalogo-cursos/proyeccion-listado.ts';
import type { SeleccionFormacion } from '../../src/seleccion-formacion/contrato.ts';
import { eleccionesVigentes } from '../../web/scripts/recorrido/formacion/crear-plan.js';
import { crearPlanValidado } from '../../web/scripts/recorrido/formacion/preferencias-plan.js';
import type { PlanElegido } from '../../web/scripts/recorrido/plan-formacion/contrato.js';
import { crearDocumentoDelPlan } from '../../web/scripts/recorrido/plan-formacion/documento.js';
import { etiquetaDeIdioma, idiomaDelTitulo } from '../../web/scripts/recorrido/plan-formacion/ficha-oferta.js';
import { fechaOficial } from '../../web/scripts/recorrido/plan-formacion/textos-documento.js';
import { casoDeFormacion } from '../fixtures/seleccion-formacion.ts';
import { type Nodo, prepararDom } from './dom.ts';

beforeEach(() => prepararDom());

function conIdiomas(plan: PlanElegido, idiomas: string[]): PlanElegido {
  const [primera, ...resto] = plan.elecciones;
  assert.ok(primera);
  const declarados = { ...primera.oferta.hechos.idiomas_declarados, motivo: 'conocido' as const, valor: idiomas };
  const oferta = { ...primera.oferta, hechos: { ...primera.oferta.hechos, idiomas_declarados: declarados } };
  return { ...plan, elecciones: [{ ...primera, oferta, idioma: idiomaConOrigen(oferta) }, ...resto] };
}

test('un plan guardado antes de que las opciones trajeran sus requisitos se sigue pintando igual', () => {
  for (const idioma of ['es', 'ca'] as const) {
    const actual = planDePrueba(idioma);
    const anterior = {
      ...actual,
      elecciones: actual.elecciones.map(({ requisitos: _sinRequisitos, ...opcion }) => opcion),
    } as unknown as PlanElegido;
    const documento = crearDocumentoDelPlan(anterior) as unknown as Nodo;
    const esperado = crearDocumentoDelPlan(actual) as unknown as Nodo;
    assert.equal(documento.querySelectorAll('.pe-ficha-compacta').length, 2);
    assert.equal(documento.textContent, esperado.textContent);
  }
});
test('con un solo curso la hoja tiene sus dos hojas, una ficha y un solo curso en el resumen', () => {
  for (const idioma of ['es', 'ca'] as const) {
    const completo = planDePrueba(idioma);
    const plan = { ...completo, elecciones: completo.elecciones.slice(0, 1) };
    const documento = crearDocumentoDelPlan(plan) as unknown as Nodo;
    assert.equal(documento.querySelectorAll('.hd-hoja').length, 2);
    assert.equal(documento.querySelectorAll('.pe-ficha-compacta').length, 1);
    assert.match(documento.querySelector('.pe-cifra')?.textContent ?? '', /^1(?:curs|curso)$/u);
    assert.doesNotMatch(documento.textContent, /Dos cursos/u);
    assert.equal(documento.querySelector('.pe-mientras-tanto'), null);
  }
});

test('el curso a tu ritmo se explica en la casilla de hoy sin crear una sesión', () => {
  for (const idioma of ['es', 'ca'] as const) {
    const plan = planDePrueba(idioma);
    const [primera] = plan.elecciones;
    assert.ok(primera);
    const sincronia = { ...primera.oferta.hechos.sincronia, motivo: 'conocido' as const, valor: 'asincrona' };
    const opcion = {
      ...primera,
      oferta: { ...primera.oferta, cierra_el: null, hechos: { ...primera.oferta.hechos, sincronia } },
    };
    const conFecha = {
      ...plan,
      confirmadoEl: '2026-11-07T08:00:00Z',
      preferencias: { ...plan.preferencias, inicio: '2026-12-01' },
      elecciones: [opcion],
    };
    const documento = crearDocumentoDelPlan(conFecha) as unknown as Nodo;
    const aviso = documento.querySelector('.pe-dia-a-ritmo');
    assert.ok(aviso);
    assert.equal(aviso.querySelector('time')?.textContent, '7');
    assert.match(
      aviso.textContent,
      idioma === 'es'
        ? /Hoy.*Curso A.*A tu ritmo\. Puedes hacerlo cualquier día desde hoy\./u
        : /Avui.*Curs A.*Al teu ritme\. Pots fer-lo qualsevol dia a partir d’avui\./u,
    );
    assert.equal(documento.querySelector('.pe-cita'), null);
    assert.equal(documento.querySelector('.pe-calendario-ics'), null);
    const aula = {
      ...opcion.oferta.hechos.calendario_aula,
      motivo: 'conocido' as const,
      valor: { tipo: 'ventana-acceso' as const, inicio: '2026-12-01', fin: '2026-12-31' },
    };
    const conAulaFutura = {
      ...opcion,
      oferta: { ...opcion.oferta, hechos: { ...opcion.oferta.hechos, calendario_aula: aula } },
    };
    const documentoFuturo = crearDocumentoDelPlan({ ...conFecha, elecciones: [conAulaFutura] }) as unknown as Nodo;
    const avisoFuturo = documentoFuturo.querySelector('.pe-dia-a-ritmo');
    assert.ok(avisoFuturo);
    assert.match(
      avisoFuturo.textContent,
      idioma === 'es' ? /Consulta las fechas de acceso en la ficha/u : /Consulta les dates d’accés a la fitxa/u,
    );
  }
});

test('sin cursos la hoja es una sola página con «Mientras tanto» y sin calendario ni fichas', () => {
  for (const idioma of ['es', 'ca'] as const) {
    const plan = { ...planDePrueba(idioma), elecciones: [] };
    const documento = crearDocumentoDelPlan(plan) as unknown as Nodo;
    assert.equal(documento.querySelectorAll('.hd-hoja').length, 1);
    assert.match(documento.querySelector('.hd-pie')?.textContent ?? '', /1 \/ 1$/u);
    const bloque = documento.querySelector('.pe-mientras-tanto');
    assert.ok(bloque);
    assert.match(bloque.textContent, idioma === 'ca' ? /Mentrestant/u : /Mientras tanto/u);
    const destinos = bloque.querySelectorAll('a').map((a) => (a as unknown as HTMLAnchorElement).href);
    assert.deepEqual(destinos, ['entender-ia.html', 'entender-ia.html#desafio', 'biblioteca.html']);
    assert.doesNotMatch(bloque.textContent, /Acreditar/u, 'Sin acreditación elegida no se cita');
    assert.equal(documento.querySelector('.pe-mes'), null);
    assert.equal(documento.querySelector('.pe-ficha-compacta'), null);
    assert.equal(documento.querySelector('.pe-calendario-ics'), null);
  }
});

test('sin cursos y con una vía de acreditación elegida, «Mientras tanto» remite a ella', () => {
  const plan = {
    ...planDePrueba('es'),
    elecciones: [],
    acreditacion: {
      codigo: 'TMVI0108',
      nombre: 'Conducción de autobuses',
      nivel: 2 as const,
      relacion: 'ocupacion' as const,
      enlaceBoe: 'https://www.boe.es/ejemplo',
      ocupacion: '8331',
      idioma: 'es' as const,
      tramite: 'https://ejemplo.invalid/tramite',
      fuente: 'https://ejemplo.invalid/fuente',
      comprobado: '2026-10-06',
      ofertaActualizada: '2026-10-06',
    },
  };
  const documento = crearDocumentoDelPlan(plan) as unknown as Nodo;
  assert.match(documento.querySelector('.pe-mientras-tanto')?.textContent ?? '', /«Acreditar tu experiencia»/u);
  assert.match(documento.textContent, /Comprobado el 6 oct\. 2026/u);
  assert.doesNotMatch(documento.textContent, /2026-10-06/u);
});

test('un curso en otra lengua lleva su etiqueta y el título se marca con su idioma, sin traducirlo', () => {
  const plan = conIdiomas(planDePrueba('es'), ['ca']);
  const [catalan] = plan.elecciones;
  assert.ok(catalan);
  assert.equal(idiomaDelTitulo(catalan), 'ca');
  assert.equal(etiquetaDeIdioma(catalan, 'es'), 'Curso en catalán');
  assert.equal(etiquetaDeIdioma(catalan, 'ca'), null, 'En la hoja en catalán no hace falta');
  const documento = crearDocumentoDelPlan(plan) as unknown as Nodo;
  assert.match(documento.textContent, /Curso en catalán/u);
  const titulos = documento
    .querySelectorAll('[lang="ca"]')
    .map((nodo) => nodo.textContent)
    .filter((texto) => texto === catalan.oferta.titulo_programa);
  assert.ok(titulos.length >= 2, 'El título se marca en el calendario y en la ficha');
  const varios = conIdiomas(planDePrueba('es'), ['ca', 'Castellano']);
  assert.ok(varios.elecciones[0]);
  assert.equal(idiomaDelTitulo(varios.elecciones[0]), null, 'Con varios idiomas no se sabe el del título');
  assert.equal(etiquetaDeIdioma(varios.elecciones[0], 'es'), null);
  const libre = conIdiomas(planDePrueba('es'), ['Anglès']);
  assert.ok(libre.elecciones[0]);
  assert.equal(etiquetaDeIdioma(libre.elecciones[0], 'es'), 'Curso en inglés');
});

test('las horas publicadas se dan en hora de Barcelona; sin zona se dice, sin inventarla', () => {
  assert.equal(fechaOficial('2026-11-10T09:00:00Z', 'es'), '10 nov. 2026, 10:00');
  assert.equal(fechaOficial('2026-07-10T09:00:00Z', 'es'), '10 jul. 2026, 11:00');
  assert.equal(fechaOficial('2026-11-10T09:00:00-00:00', 'es'), '10 nov. 2026, 09:00 (huso horario por confirmar)');
  assert.equal(fechaOficial('2026-11-10', 'ca'), '10 de nov. del 2026');
});

test('el plan se valida con uno o ningún curso y las elecciones vigentes respetan el bloque vacío', () => {
  const caso = casoDeFormacion();
  const plan = planDePrueba('es');
  const [ia] = plan.elecciones;
  assert.ok(ia);
  const datos = {
    actual: caso.seleccion,
    preferencias: caso.preferencias,
    nivelDigital: 'inicial' as const,
    disponibilidad: { dias: [1], minutosPorDia: 30, inicio: '2026-10-23' },
    objetivo: 'Objetivo',
    idioma: 'es' as const,
    perfil: null,
  };
  assert.equal(crearPlanValidado({ ...datos, ia, digital: null }).elecciones.length, 1);
  assert.deepEqual(crearPlanValidado({ ...datos, ia: null, digital: null }).elecciones, []);
  assert.throws(() => crearPlanValidado({ ...datos, ia: null, digital: ia }), /no es válido/u);
  const seleccion = { opciones: { ia: [ia], digital: [] } } as unknown as SeleccionFormacion;
  assert.deepEqual(eleccionesVigentes(seleccion, seleccion, ia.oferta.unidad.id, null), { ia, digital: null });
  assert.deepEqual(eleccionesVigentes(seleccion, seleccion, null, null), { ia: null, digital: null });
  const sinOferta = { opciones: { ia: [], digital: [] } } as unknown as SeleccionFormacion;
  assert.equal(eleccionesVigentes(seleccion, sinOferta, ia.oferta.unidad.id, null), null);
});
