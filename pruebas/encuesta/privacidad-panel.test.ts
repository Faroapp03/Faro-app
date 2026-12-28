import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { crearPuntoDeEncuesta } from '../../src/encuesta/punto-publico.ts';
import { leerResultadosEncuesta } from '../../web/administracion/cliente-encuesta.js';
import {
  envio,
  montarEncuesta,
  PARTICIPANTE_COMPLETO,
  PARTICIPANTE_SIN_INFORME,
  PROFESIONAL_COMPLETO,
} from './montaje.ts';

type Grupo = readonly [alias: string, cantidad: number, conInforme?: number];
type Tipo = 'profesional' | 'participante';
type Panel = Awaited<ReturnType<typeof montarEncuesta>>;

async function usar(m: Panel, tipo: Tipo, [nombre, n, conInforme = n]: Grupo) {
  const alta = await m.panel('encuesta/crear-lote', m.token, { tipo, nombre, cantidad: 50, compartido: true });
  assert.equal(alta.status, ESTADO_HTTP.correcto);
  const { codigos } = (await alta.json()) as { codigos: { codigo: string }[] };
  const codigo = codigos[0]?.codigo;
  assert.ok(codigo);
  const punto = crearPuntoDeEncuesta();
  for (let i = 0; i < n; i += 1) {
    const ficha = i < conInforme ? PARTICIPANTE_COMPLETO : PARTICIPANTE_SIN_INFORME;
    const respuestas = tipo === 'profesional' ? PROFESIONAL_COMPLETO : ficha;
    const r = await punto(envio({ codigo, respuestas }), m.encuesta);
    assert.deepEqual(await r.json(), { estado: 'registrada' });
  }
}

async function simular(grupos: Grupo[], tipo: Tipo = 'participante') {
  using db = new DatabaseSync(':memory:');
  const m = await montarEncuesta(db);
  for (const grupo of grupos) {
    await usar(m, tipo, grupo);
  }
  async function consultar(ruta: string) {
    const r = await m.panel(ruta, m.token);
    assert.equal(r.status, ESTADO_HTTP.correcto);
    return ((await r.json()) as { encuesta: unknown }).encuesta;
  }
  assert.equal(leerResultadosEncuesta(await consultar('encuesta/resultados')).recuentos, null);
  const cierre = await consultar('encuesta/cerrar');
  assert.deepEqual(await consultar('encuesta/resultados'), cierre);
  const datos = leerResultadosEncuesta(cierre);
  assert.deepEqual(
    datos.lotes.map((l) => l.consumidos),
    grupos.map((g) => g[1]),
  );
  const resumen = datos.recuentos?.[tipo];
  assert.ok(resumen);
  return resumen;
}

test('la suma global no cambia al intercambiar respuestas entre lotes del piloto', async () => {
  const a = 5;
  const b = 7;
  const c = 9;
  const antes = await simular([
    ['A', a, 0],
    ['B', b],
    ['C', c],
  ]);
  const despues = await simular([
    ['A', a],
    ['B', b, 2],
    ['C', c],
  ]);
  assert.deepEqual(antes, despues);
  assert.equal(antes.respuestas, a + b + c);
  assert.equal(antes.preguntas.comprension?.denominador, b + c);
});

test('la reserva se aplica en cierre y relectura, por pregunta y por base, incluso con ampliaciones', async () => {
  const mitad = 5;
  const minimo = 10;
  const casi = mitad - 1;
  const ampliacion = 7;
  const mayor = 12;
  const pequeno = await simular([
    ['A', casi],
    ['B', mitad],
  ]);
  assert.deepEqual(pequeno.preguntas, {});
  const duplicado = await simular([
    ['Entidad A', ampliacion],
    ['ENTIDAD A', ampliacion],
  ]);
  assert.deepEqual(duplicado.preguntas, {});
  const parcial = await simular([
    ['A', mayor, minimo],
    ['B', casi, 0],
  ]);
  assert.equal(parcial.preguntas.informe?.denominador, mayor + casi);
  assert.equal(parcial.preguntas.comprension, undefined);
  assert.equal(parcial.preguntas.formacion, undefined);
  const limite = await simular([
    ['A', mitad],
    ['B', mitad],
  ]);
  assert.equal(limite.preguntas.ocupacion?.denominador, minimo);
});

test('orientación se evalúa aparte y respeta el mínimo de tres respuestas de más de una entidad', async () => {
  const minimo = 3;
  const dos = await simular(
    [
      ['A', 1],
      ['B', 1],
    ],
    'profesional',
  );
  assert.deepEqual(dos.preguntas, {});
  const unGrupo = await simular([['A', minimo]], 'profesional');
  assert.deepEqual(unGrupo.preguntas, {});
  const tres = await simular(
    [
      ['A', 2],
      ['B', 1],
    ],
    'profesional',
  );
  assert.equal(tres.preguntas.ayudaOrientacion?.denominador, minimo);
});
