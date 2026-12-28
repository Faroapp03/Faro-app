import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { crearPuntoDeEncuesta, responderEstadoAbierta } from '../../src/encuesta/punto-publico.ts';
import { leerResultadosEncuesta } from '../../web/administracion/cliente-encuesta.js';
import { envio, montarEncuesta, PARTICIPANTE_COMPLETO } from './montaje.ts';

type Montaje = Awaited<ReturnType<typeof montarEncuesta>>;

async function vistaPublica({ panel, encuesta }: Montaje) {
  const estado = await responderEstadoAbierta(new Request('https://faro.example/encuesta/estado-abierta'), () =>
    encuesta.abiertaDisponible(),
  );
  assert.equal(estado.status, ESTADO_HTTP.correcto);
  assert.match(estado.headers.get('cache-control') ?? '', /no-store/);
  const publico = await estado.json();
  assert.deepEqual(publico, { disponible: true });
  const errores = [];
  for (const ruta of ['encuesta/resultados', 'encuesta/resultados-abierta']) {
    const denegada = await panel(ruta, '', {}, { 'cf-access-jwt-assertion': null, 'x-faro-sesion': null });
    assert.equal(denegada.status, ESTADO_HTTP.prohibido);
    assert.match(denegada.headers.get('cache-control') ?? '', /no-store/);
    errores.push(await denegada.text());
  }
  return { publico, errores };
}

const CUPO = 7;
const USO_PARCIAL = 3;
const USOS = [0, USO_PARCIAL, CUPO];

async function crearLotes({ panel, token }: Montaje, compartido: boolean) {
  const lotes = [];
  for (const [indice, usados] of USOS.entries()) {
    const nombre = `Grupo ficticio ${indice + 1}`;
    const alta = await panel('encuesta/crear-lote', token, {
      tipo: 'participante',
      cantidad: CUPO,
      nombre,
      compartido,
    });
    assert.equal(alta.status, ESTADO_HTTP.correcto);
    const { codigos } = (await alta.json()) as { codigos: { codigo: string }[] };
    assert.equal(codigos.length, compartido ? 1 : CUPO);
    lotes.push({ nombre, codigos, usados });
  }
  return lotes;
}

type Lotes = Awaited<ReturnType<typeof crearLotes>>;

async function usarLote({ encuesta }: Montaje, lote: Lotes[number], compartido: boolean) {
  const punto = crearPuntoDeEncuesta();
  for (let indice = 0; indice < lote.usados; indice += 1) {
    const invitacion = lote.codigos[compartido ? 0 : indice];
    assert.ok(invitacion);
    const peticion = () =>
      envio({ codigo: invitacion.codigo, respuestas: PARTICIPANTE_COMPLETO }, { 'cf-connecting-ip': '192.0.2.7' });
    const aceptada = await punto(peticion(), encuesta);
    assert.equal(aceptada.status, ESTADO_HTTP.correcto);
    assert.deepEqual(await aceptada.json(), { estado: 'registrada' });
    if (!compartido || indice + 1 === CUPO) {
      const repetida = await crearPuntoDeEncuesta()(peticion(), encuesta);
      assert.equal(repetida.status, ESTADO_HTTP.conflicto);
      assert.deepEqual(await repetida.json(), { error: 'codigo_no_valido' });
    }
  }
}

async function verificarPanel(montaje: Montaje, lotes: Lotes, antes: Awaited<ReturnType<typeof vistaPublica>>) {
  const { panel, token } = montaje;
  for (const ruta of ['encuesta/resultados', 'encuesta/cerrar']) {
    const resultado = await panel(ruta, token);
    assert.equal(resultado.status, ESTADO_HTTP.correcto);
    const datos = leerResultadosEncuesta(((await resultado.json()) as { encuesta: unknown }).encuesta);
    assert.deepEqual(
      datos.lotes.map(({ nombre, emitidos, consumidos, sinUsar }) => ({ nombre, emitidos, consumidos, sinUsar })),
      lotes.map(({ nombre, usados }) => ({ nombre, emitidos: CUPO, consumidos: usados, sinUsar: CUPO - usados })),
    );
    const total = USOS.reduce((suma, n) => suma + n, 0);
    assert.equal(datos.totales.participante.consumidos, total);
    assert.equal(datos.totales.participante.emitidos, CUPO * lotes.length);
    if (ruta === 'encuesta/cerrar') {
      assert.equal(datos.recuentos?.participante.respuestas, total);
    }
    assert.deepEqual(await vistaPublica(montaje), antes);
  }
}

for (const compartido of [false, true]) {
  const acceso = compartido ? 'con enlace compartido' : 'con códigos individuales';
  test(`solo el panel conoce los consumos por lote ${acceso}`, async () => {
    using db = new DatabaseSync(':memory:');
    const montaje = await montarEncuesta(db);
    const antes = await vistaPublica(montaje);
    const lotes = await crearLotes(montaje, compartido);
    assert.deepEqual(await vistaPublica(montaje), antes);
    for (const lote of lotes) {
      await usarLote(montaje, lote, compartido);
      assert.deepEqual(await vistaPublica(montaje), antes);
    }
    await verificarPanel(montaje, lotes, antes);
  });
}
