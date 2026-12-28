import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { codigoNuevo, huellaDelCodigo } from '../../src/encuesta/codigos.ts';
import { EncuestaInvalida, MAX_CODIGOS_POR_LOTE, MIN_CODIGOS_POR_LOTE } from '../../src/encuesta/contrato.ts';
import { leerLoteNuevo } from '../../src/encuesta/contrato-lotes.ts';
import type { TipoDeCodigo } from '../../src/encuesta/cuestionario.ts';
import { crearPuntoDeEncuesta } from '../../src/encuesta/punto-publico.ts';
import { TEXTOS_ENCUESTA as CATALAN } from '../../web/idiomas/ca/encuesta.js';
import { TEXTOS_ENCUESTA as CASTELLANO } from '../../web/idiomas/es/encuesta.js';
import {
  envio,
  montarEncuesta,
  PARTICIPANTE_COMPLETO,
  PARTICIPANTE_SIN_INFORME,
  PROFESIONAL_COMPLETO,
} from './montaje.ts';

type Montaje = Awaited<ReturnType<typeof montarEncuesta>>;
interface Lote {
  id: string;
  emitidos: number;
  consumidos: number;
  sinUsar: number;
}
interface Encuesta {
  lotes: Lote[];
  totales: Record<TipoDeCodigo, { emitidos: number; consumidos: number; sinUsar: number }>;
  recuentos: Record<
    TipoDeCodigo,
    { respuestas: number; preguntas: Record<string, { valores: Record<string, number> }> }
  >;
}

const MAXIMO = 3;
const DE_MAS = 2;
const SIN_AGOTAR = 5;
const LARGO_HUELLA = 64;
const CON_DECIMALES = 3.5;
const NO_ENTEROS = [-1, CON_DECIMALES, String(MIN_CODIGOS_POR_LOTE), null];
const FORMATO = { participante: /^PART(-[0-9A-HJKMNP-TV-Z]{4}){7}$/, profesional: /^PROF(-[0-9A-HJKMNP-TV-Z]{4}){7}$/ };
const RESPUESTAS = { participante: PARTICIPANTE_COMPLETO, profesional: PROFESIONAL_COMPLETO };

async function loteCompartido(montaje: Montaje, tipo: TipoDeCodigo, cantidad = MAXIMO) {
  const creado = await montaje.panel('encuesta/crear-lote', montaje.token, {
    tipo,
    cantidad,
    nombre: 'Entitat del barri',
    compartido: true,
  });
  assert.equal(creado.status, ESTADO_HTTP.correcto);
  const { lote, codigos } = (await creado.json()) as { lote: Lote; codigos: { codigo: string }[] };
  assert.equal(codigos.length, 1, 'un lote compartido tiene un solo enlace');
  return { lote, codigo: codigos[0]?.codigo ?? '' };
}
async function responder(montaje: Montaje, codigo: string, respuestas: unknown = PARTICIPANTE_COMPLETO) {
  const respuesta = await crearPuntoDeEncuesta()(envio({ codigo, respuestas }), montaje.encuesta);
  return { estado: respuesta.status, cuerpo: await respuesta.text() };
}
async function encuestaDe(respuesta: Response): Promise<Encuesta> {
  assert.equal(respuesta.status, ESTADO_HTTP.correcto);
  return ((await respuesta.json()) as { encuesta: Encuesta }).encuesta;
}
const huellasGuardadas = (db: DatabaseSync) => db.prepare('SELECT count(*) AS n FROM encuesta_codigos').get()?.n;
const consumidos = (db: DatabaseSync) => db.prepare('SELECT consumidos FROM encuesta_lotes').get()?.consumidos;

function comprobarReserva(db: DatabaseSync, datos: Encuesta['recuentos']['participante']) {
  assert.equal(datos.preguntas.informe, null);
  assert.equal(datos.preguntas.formacion, null);
  const celda = db.prepare('SELECT recuento AS n FROM encuesta_recuentos WHERE pregunta=? AND valor=?');
  assert.equal(celda.get('informe', 'visto')?.n, 2);
  assert.equal(celda.get('formacion', '5')?.n, 2);
}

test('un lote compartido de 3 admite exactamente 3 respuestas y rechaza la cuarta con codigo_no_valido', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    const { lote, codigo } = await loteCompartido(montaje, 'participante');
    assert.match(codigo, FORMATO.participante);
    assert.deepEqual([lote.emitidos, lote.consumidos, lote.sinUsar], [MAXIMO, 0, MAXIMO]);
    assert.deepEqual(
      { ...db.prepare('SELECT emitidos,compartido FROM encuesta_lotes').get() },
      {
        emitidos: MAXIMO,
        compartido: 1,
      },
    );
    const mensaje = montaje.mensajes.find((m) => m.ruta === '/encuesta/crear-lote');
    assert.ok(mensaje && !mensaje.cuerpo.includes(codigo));
    const enviado = (JSON.parse(mensaje.cuerpo) as { lote: { huellas: string[]; respuestasMaximas: number } }).lote;
    assert.deepEqual([enviado.huellas, enviado.respuestasMaximas], [[huellaDelCodigo(codigo)], MAXIMO]);
    const inexistente = await responder(montaje, codigoNuevo('participante'));
    for (const [i, respuestas] of [PARTICIPANTE_COMPLETO, PARTICIPANTE_SIN_INFORME, PARTICIPANTE_COMPLETO].entries()) {
      assert.equal((await responder(montaje, codigo, respuestas)).estado, ESTADO_HTTP.correcto, `respuesta ${i + 1}`);
      assert.equal(consumidos(db), i + 1);
      assert.equal(huellasGuardadas(db), i + 1 < MAXIMO ? 1 : 0);
    }
    const cuarta = await responder(montaje, codigo);
    assert.equal(cuarta.estado, ESTADO_HTTP.conflicto);
    assert.equal(cuarta.cuerpo, '{"error":"codigo_no_valido"}');
    assert.deepEqual(cuarta, inexistente, 'el lote agotado responde igual que un código que no existe');
    assert.equal(consumidos(db), MAXIMO);
    const abierta = await encuestaDe(await montaje.panel('encuesta/resultados', montaje.token));
    const [agotado] = abierta.lotes;
    assert.deepEqual([agotado?.emitidos, agotado?.consumidos, agotado?.sinUsar], [MAXIMO, MAXIMO, 0]);
    const cerrada = await encuestaDe(await montaje.panel('encuesta/cerrar', montaje.token));
    const participantes = cerrada.recuentos.participante;
    assert.equal(participantes.respuestas, MAXIMO);
    assert.equal(cerrada.totales.participante.consumidos, MAXIMO);
    comprobarReserva(db, participantes);
    assert.equal(cerrada.recuentos.profesional.respuestas, 0);
  } finally {
    db.close();
  }
});

test('el mismo enlace compartido sirve a la vez desde varios dispositivos y nunca pasa de su máximo', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    const { codigo } = await loteCompartido(montaje, 'profesional');
    assert.match(codigo, FORMATO.profesional);
    const envios = Array.from({ length: MAXIMO + DE_MAS }, () => responder(montaje, codigo, RESPUESTAS.profesional));
    const estados = (await Promise.all(envios)).map((r) => r.estado);
    assert.equal(estados.filter((estado) => estado === ESTADO_HTTP.correcto).length, MAXIMO);
    assert.equal(estados.filter((estado) => estado === ESTADO_HTTP.conflicto).length, DE_MAS);
    assert.equal(consumidos(db), MAXIMO);
    assert.equal(huellasGuardadas(db), 0);
    const cerrada = await encuestaDe(await montaje.panel('encuesta/cerrar', montaje.token));
    assert.equal(cerrada.recuentos.profesional.respuestas, MAXIMO);
  } finally {
    db.close();
  }
});

test('cerrar la ronda invalida el enlace compartido aunque no haya llegado a su máximo', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    const cantidad = SIN_AGOTAR;
    const { codigo } = await loteCompartido(montaje, 'participante', cantidad);
    assert.equal((await responder(montaje, codigo)).estado, ESTADO_HTTP.correcto);
    const cerrada = await encuestaDe(await montaje.panel('encuesta/cerrar', montaje.token));
    assert.deepEqual(cerrada.totales.participante, { emitidos: cantidad, consumidos: 1, sinUsar: cantidad - 1 });
    assert.equal(cerrada.recuentos.participante.respuestas, 1);
    assert.equal(huellasGuardadas(db), 0);
    const inexistente = await responder(montaje, codigoNuevo('participante'));
    assert.deepEqual(await responder(montaje, codigo), inexistente);
    const abierta = await montaje.panel('encuesta/abrir-ronda', montaje.token, { nombre: 'Segunda ronda' });
    assert.equal(abierta.status, ESTADO_HTTP.correcto);
    assert.deepEqual(await responder(montaje, codigo), inexistente);
    assert.equal(consumidos(db), 1);
  } finally {
    db.close();
  }
});

test('un lote compartido convive con los de un enlace por persona, que siguen siendo de un solo uso', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    for (const cuerpo of [
      { tipo: 'participante', cantidad: MAXIMO, nombre: 'Lote por persona' },
      { tipo: 'participante', cantidad: MAXIMO, nombre: 'Lote por persona', compartido: false },
    ]) {
      const creado = await montaje.panel('encuesta/crear-lote', montaje.token, cuerpo);
      const { codigos } = (await creado.json()) as { codigos: { codigo: string }[] };
      assert.equal(codigos.length, MAXIMO, JSON.stringify(cuerpo));
      const [primero = ''] = codigos.map((c) => c.codigo);
      assert.equal((await responder(montaje, primero)).estado, ESTADO_HTTP.correcto);
      assert.equal((await responder(montaje, primero)).estado, ESTADO_HTTP.conflicto, 'un solo uso');
    }
    const { codigo } = await loteCompartido(montaje, 'participante');
    assert.equal((await responder(montaje, codigo)).estado, ESTADO_HTTP.correcto);
    assert.equal((await responder(montaje, codigo)).estado, ESTADO_HTTP.correcto, 'el compartido admite otra');
    const filas = db.prepare('SELECT compartido, emitidos, consumidos FROM encuesta_lotes ORDER BY numero').all();
    assert.deepEqual(
      filas.map((f) => ({ ...f })),
      [
        { compartido: 0, emitidos: 3, consumidos: 1 },
        { compartido: 0, emitidos: 3, consumidos: 1 },
        { compartido: 1, emitidos: 3, consumidos: 2 },
      ],
    );
    assert.equal(huellasGuardadas(db), 2 * (MAXIMO - 1) + 1);
  } finally {
    db.close();
  }
});

test('el contrato rechaza las cantidades fuera de rango en los dos modos y no crea nada', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    assert.equal((await montaje.panel('encuesta/resultados', montaje.token)).status, ESTADO_HTTP.correcto);
    for (const modo of [{}, { compartido: false }, { compartido: true }]) {
      const pedir = (cantidad: unknown) =>
        montaje.panel('encuesta/crear-lote', montaje.token, { tipo: 'participante', cantidad, ...modo });
      for (const cantidad of [0, 1, MIN_CODIGOS_POR_LOTE - 1]) {
        const r = await pedir(cantidad);
        assert.equal(r.status, ESTADO_HTTP.solicitudIncorrecta, `${JSON.stringify(modo)} ${cantidad}`);
        assert.deepEqual(await r.json(), { error: 'lote_demasiado_pequeno', minimo: MIN_CODIGOS_POR_LOTE });
      }
      for (const cantidad of [MAX_CODIGOS_POR_LOTE + 1, ...NO_ENTEROS]) {
        const r = await pedir(cantidad);
        assert.equal(r.status, ESTADO_HTTP.solicitudIncorrecta, `${JSON.stringify(modo)} ${cantidad}`);
        assert.deepEqual(await r.json(), { error: 'solicitud_invalida' });
      }
    }
    for (const compartido of ['si', 1, null]) {
      const cuerpo = { tipo: 'participante', cantidad: MIN_CODIGOS_POR_LOTE, compartido };
      const r = await montaje.panel('encuesta/crear-lote', montaje.token, cuerpo);
      assert.equal(r.status, ESTADO_HTTP.solicitudIncorrecta, JSON.stringify(compartido));
      assert.deepEqual(await r.json(), { error: 'solicitud_invalida' });
    }
    assert.equal(db.prepare('SELECT count(*) AS n FROM encuesta_lotes').get()?.n, 0);
    for (const cantidad of [MIN_CODIGOS_POR_LOTE, MAX_CODIGOS_POR_LOTE]) {
      const { lote } = await loteCompartido(montaje, 'profesional', cantidad);
      assert.equal(lote.emitidos, cantidad);
    }
    assert.equal(huellasGuardadas(db), 2);
  } finally {
    db.close();
  }
});

test('el objeto durable solo acepta un lote compartido con una huella y de 3 a 200 respuestas', () => {
  const huella = (letra: string) => letra.repeat(LARGO_HUELLA);
  const base = { id: '22222222-2222-4222-8222-222222222222', tipo: 'participante', nombre: null };
  const unaHuella = { ...base, huellas: [huella('a')] };
  assert.deepEqual(leerLoteNuevo({ ...unaHuella, respuestasMaximas: MIN_CODIGOS_POR_LOTE }), {
    ...unaHuella,
    respuestasMaximas: MIN_CODIGOS_POR_LOTE,
  });
  for (const respuestasMaximas of [MIN_CODIGOS_POR_LOTE - 1, MAX_CODIGOS_POR_LOTE + 1, ...NO_ENTEROS]) {
    assert.throws(
      () => leerLoteNuevo({ ...unaHuella, respuestasMaximas }),
      EncuestaInvalida,
      String(respuestasMaximas),
    );
  }
  const tres = [huella('a'), huella('b'), huella('c')];
  assert.throws(() => leerLoteNuevo({ ...base, huellas: tres, respuestasMaximas: MAXIMO }), EncuestaInvalida);
  assert.throws(() => leerLoteNuevo(unaHuella), EncuestaInvalida);
  assert.deepEqual(leerLoteNuevo({ ...base, huellas: tres }), { ...base, huellas: tres });
});

test('el aviso del código que no sirve cubre el lote agotado, en castellano y en catalán', () => {
  assert.match(CASTELLANO['encuesta.estado.codigo-no-valido'] ?? '', /alcanzado el número máximo de respuestas/u);
  assert.match(CATALAN['encuesta.estado.codigo-no-valido'] ?? '', /arribat al nombre màxim de respostes/u);
});
