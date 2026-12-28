import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { MS_POR_MINUTO } from '../../src/comun/tiempo.ts';
import { MAX_ENVIOS_ABIERTOS_POR_MINUTO, RESPUESTAS_POR_PUBLICACION } from '../../src/encuesta/abierta-sqlite.ts';
import type { CambioAbierta } from '../../src/encuesta/contrato-abierta.ts';
import { leerResultadoAbiertaSesion, leerResultadoEncuestaSesion } from '../../src/encuesta/contrato-sesion.ts';
import { crearPuntoDeEncuesta, crearPuntoDeEncuestaAbierta } from '../../src/encuesta/punto-publico.ts';
import {
  envio,
  montarEncuesta,
  PARTICIPANTE_COMPLETO,
  PARTICIPANTE_SIN_INFORME,
  PROFESIONAL_COMPLETO,
} from './montaje.ts';

type Montaje = Awaited<ReturnType<typeof montarEncuesta>>;
const MINUTO_DE_PRUEBA = 10;

async function consultarAbierta({ panel, token }: Montaje) {
  const respuesta = await panel('encuesta/resultados-abierta', token);
  assert.equal(respuesta.status, ESTADO_HTTP.correcto);
  const resultado = leerResultadoAbiertaSesion(await respuesta.json());
  assert.equal(resultado.estado, 'activa');
  assert.ok(resultado.abierta);
  return resultado.abierta;
}

async function comprobarRechazos(
  recibir: ReturnType<typeof crearPuntoDeEncuestaAbierta>,
  encuesta: Montaje['encuesta'],
) {
  for (const cuerpo of [
    { respuestas: PROFESIONAL_COMPLETO },
    { respuestas: PARTICIPANTE_SIN_INFORME, codigo: 'PART-SINTETICO' },
    { respuestas: PARTICIPANTE_SIN_INFORME, navegador: 'huella-ficticia' },
    { respuestas: { ...PARTICIPANTE_SIN_INFORME, comprension: 3 } },
  ]) {
    assert.equal((await recibir(envio(cuerpo), encuesta)).status, ESTADO_HTTP.solicitudIncorrecta);
  }
}

test('la encuesta abierta pasa solo celdas, las agrega por grupos y mantiene aparte las cifras del piloto', async (t) => {
  let ahora = Date.now();
  t.mock.method(Date, 'now', () => ahora);
  using db = new DatabaseSync(':memory:');
  const montaje = await montarEncuesta(db);
  const { encuesta, mensajes, panel, token } = montaje;
  const recibir = crearPuntoDeEncuestaAbierta();
  await comprobarRechazos(crearPuntoDeEncuestaAbierta(), encuesta);
  for (let i = 0; i <= RESPUESTAS_POR_PUBLICACION; i += 1) {
    if (i === RESPUESTAS_POR_PUBLICACION) {
      ahora += MS_POR_MINUTO;
    }
    const respuestas = i === 0 ? PARTICIPANTE_COMPLETO : PARTICIPANTE_SIN_INFORME;
    const r = await recibir(
      envio(
        { respuestas },
        {
          'cf-connecting-ip': '192.0.2.1',
          cookie: 'sesion=ficticia',
          'user-agent': 'agente-ficticio',
        },
      ),
      encuesta,
    );
    assert.equal(r.status, ESTADO_HTTP.correcto);
    assert.equal(r.headers.get('set-cookie'), null);
    if (i === 0) {
      assert.equal((await consultarAbierta(montaje)).respuestas, 0);
    }
  }
  const agregadas = await consultarAbierta(montaje);
  assert.equal(agregadas.respuestas, RESPUESTAS_POR_PUBLICACION);
  assert.equal(agregadas.preguntas.informe?.valores.visto, 1);
  assert.equal(agregadas.preguntas.comprension?.denominador, 1);
  assert.ok(Object.values(agregadas.preguntas).every((p) => p.meta === null));
  const piloto = leerResultadoEncuestaSesion(await (await panel('encuesta/resultados', token)).json());
  assert.equal(piloto.estado, 'activa');
  assert.equal(piloto.encuesta.ronda.respuestas, 0);
  assert.equal((await panel('encuesta/resultados-abierta', 'invalida')).status, ESTADO_HTTP.prohibido);
  const enviados = mensajes.filter((m) => m.ruta === '/encuesta/responder-abierta');
  assert.equal(enviados.length, RESPUESTAS_POR_PUBLICACION + 1);
  assert.ok(enviados.every(({ cuerpo }) => Object.keys(JSON.parse(cuerpo)).join(',') === 'celdas'));
  assert.doesNotMatch(JSON.stringify(enviados), /192\.0\.2\.1|fictici|cookie|huella/);
  assert.deepEqual(
    db.prepare('SELECT pendientes,publicadas FROM encuesta_abierta_estado').get(),
    Object.assign(Object.create(null), { pendientes: 1, publicadas: RESPUESTAS_POR_PUBLICACION }),
  );
});

async function cambiar({ panel, token }: Montaje, accion: CambioAbierta['accion'], revisionEsperada: number) {
  const respuesta = await panel('encuesta/cambiar-abierta', token, { accion, revisionEsperada });
  assert.equal(respuesta.status, ESTADO_HTTP.correcto);
  const resultado = leerResultadoAbiertaSesion(await respuesta.json());
  assert.ok('control' in resultado);
  return resultado;
}

const envioAbierto = () => envio({ respuestas: PARTICIPANTE_SIN_INFORME });

test('los interruptores son independientes y solo el panel con sesión puede pausar la abierta', async () => {
  using db = new DatabaseSync(':memory:');
  const montaje = await montarEncuesta(db);
  const { encuesta, panel, token } = montaje;
  const lote = await panel('encuesta/crear-lote', token, { tipo: 'participante', cantidad: 3 });
  assert.equal(lote.status, ESTADO_HTTP.correcto);
  const { codigos } = (await lote.json()) as { codigos: { codigo: string }[] };
  const recibir = crearPuntoDeEncuestaAbierta();
  const cambio = { accion: 'pausar', revisionEsperada: 0 };
  assert.equal((await panel('encuesta/cambiar-abierta', 'invalida', cambio)).status, ESTADO_HTTP.prohibido);
  assert.equal(await encuesta.abiertaDisponible(), true);
  assert.deepEqual((await cambiar(montaje, 'pausar', 0)).control, { habilitada: false, revision: 1 });
  assert.equal(await encuesta.abiertaDisponible(), false);
  assert.equal((await recibir(envioAbierto(), encuesta)).status, ESTADO_HTTP.prohibido);
  const piloto = envio({ codigo: codigos[0]?.codigo, respuestas: PARTICIPANTE_SIN_INFORME });
  assert.equal((await crearPuntoDeEncuesta()(piloto, encuesta)).status, ESTADO_HTTP.correcto);
  db.exec("UPDATE administracion_controles SET documento=json_set(documento, '$.secciones.encuesta', json('false'))");
  assert.deepEqual((await cambiar(montaje, 'reanudar', 1)).control, { habilitada: true, revision: 2 });
  assert.equal(await encuesta.abiertaDisponible(), true);
  assert.equal((await recibir(envioAbierto(), encuesta)).status, ESTADO_HTTP.correcto);
});

test('reiniciar borra los dos agregados de la abierta y conserva la pausa y el límite en curso', async (t) => {
  const tiempo = t.mock.method(Date, 'now', () => MINUTO_DE_PRUEBA * MS_POR_MINUTO);
  using db = new DatabaseSync(':memory:');
  const montaje = await montarEncuesta(db);
  const { encuesta } = montaje;
  const enviar = () => crearPuntoDeEncuestaAbierta()(envioAbierto(), encuesta);
  for (let i = 0; i < RESPUESTAS_POR_PUBLICACION; i += 1) {
    assert.equal((await enviar()).status, ESTADO_HTTP.correcto);
  }
  tiempo.mock.mockImplementation(() => (MINUTO_DE_PRUEBA + 1) * MS_POR_MINUTO);
  assert.equal((await enviar()).status, ESTADO_HTTP.correcto);
  const pausa = await cambiar(montaje, 'pausar', 0);
  assert.equal(pausa.abierta?.respuestas, RESPUESTAS_POR_PUBLICACION);
  const obsoleta = await cambiar(montaje, 'reiniciar', 0);
  assert.equal(obsoleta.estado, 'conflicto');
  assert.equal(obsoleta.abierta?.respuestas, RESPUESTAS_POR_PUBLICACION);
  const reiniciada = await cambiar(montaje, 'reiniciar', 1);
  assert.equal(reiniciada.estado, 'activa');
  assert.deepEqual(reiniciada.control, { habilitada: false, revision: 2 });
  assert.equal(reiniciada.abierta?.respuestas, 0);
  assert.equal(db.prepare('SELECT pendientes FROM encuesta_abierta_estado').get()?.pendientes, 0);
  assert.equal(db.prepare('SELECT sum(pendientes+publicadas) AS suma FROM encuesta_abierta_recuentos').get()?.suma, 0);
  assert.equal(db.prepare('SELECT envios FROM encuesta_abierta_estado').get()?.envios, 1);
});

test('un cuestionario anterior detiene la abierta y conserva sus datos hasta el reinicio explícito', async () => {
  using db = new DatabaseSync(':memory:');
  const montaje = await montarEncuesta(db);
  const { encuesta } = montaje;
  const recibir = crearPuntoDeEncuestaAbierta();
  assert.equal((await recibir(envioAbierto(), encuesta)).status, ESTADO_HTTP.correcto);
  db.exec("UPDATE encuesta_abierta_estado SET cuestionario='anterior-ficticio'");
  assert.equal(await encuesta.abiertaDisponible(), false);
  assert.equal((await recibir(envioAbierto(), encuesta)).status, ESTADO_HTTP.prohibido);
  assert.equal((await cambiar(montaje, 'reanudar', 0)).abierta, null);
  assert.equal(db.prepare('SELECT pendientes FROM encuesta_abierta_estado').get()?.pendientes, 1);
  assert.equal((await cambiar(montaje, 'reiniciar', 1)).abierta?.respuestas, 0);
  assert.equal(await encuesta.abiertaDisponible(), true);
});

test('el límite de la encuesta abierta se comparte entre instancias y se renueva en el siguiente minuto', async (t) => {
  const tiempo = t.mock.method(Date, 'now', () => MINUTO_DE_PRUEBA * MS_POR_MINUTO);
  const db = new DatabaseSync(':memory:');
  try {
    const { encuesta } = await montarEncuesta(db);
    const enviar = () => crearPuntoDeEncuestaAbierta()(envio({ respuestas: PARTICIPANTE_SIN_INFORME }), encuesta);
    const estados = await Promise.all(Array.from({ length: MAX_ENVIOS_ABIERTOS_POR_MINUTO + 1 }, enviar));
    assert.equal(estados.filter((r) => r.status === ESTADO_HTTP.correcto).length, MAX_ENVIOS_ABIERTOS_POR_MINUTO);
    assert.equal(estados.find((r) => r.status === ESTADO_HTTP.demasiadasPeticiones)?.headers.get('retry-after'), '60');
    tiempo.mock.mockImplementation(() => (MINUTO_DE_PRUEBA + 1) * MS_POR_MINUTO);
    assert.equal((await enviar()).status, ESTADO_HTTP.correcto);
  } finally {
    db.close();
  }
});
