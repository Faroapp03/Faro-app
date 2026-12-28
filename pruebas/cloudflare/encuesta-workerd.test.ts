import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const requerir = createRequire(import.meta.url);
const HTTP_CORRECTO = 200;

const ENTRADA = `
import { cerrarEncuestaSqlite, crearLoteSqlite, leerResultadosSqlite, responderSqlite } from ${JSON.stringify(
  fileURLToPath(new URL('../../src/encuesta/almacen-sqlite.ts', import.meta.url)),
)};
import { codigoNuevo, huellaDelCodigo } from ${JSON.stringify(
  fileURLToPath(new URL('../../src/encuesta/codigos.ts', import.meta.url)),
)};
import { leerRespuestas } from ${JSON.stringify(fileURLToPath(new URL('../../src/encuesta/contrato.ts', import.meta.url)))};
import { crearCeldas, prepararEncuestaSqlite } from ${JSON.stringify(
  fileURLToPath(new URL('../../src/encuesta/esquema-sqlite.ts', import.meta.url)),
)};
import { crearPuntoDeEncuesta } from ${JSON.stringify(
  fileURLToPath(new URL('../../src/encuesta/punto-publico.ts', import.meta.url)),
)};
import { sqlDelObjetoDurable } from ${JSON.stringify(
  fileURLToPath(new URL('../../src/plataforma/acceso-publico/durable.ts', import.meta.url)),
)};
const VERSION_1 = [
  'CREATE TABLE publico_estado (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL)',
  'INSERT INTO publico_estado VALUES(1,1)',
  'ALTER TABLE publico_estado ADD COLUMN encuesta_version INTEGER NOT NULL DEFAULT 0 CHECK(encuesta_version IN (0,1))',
  'CREATE TABLE encuesta_estado (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL CHECK(version=1), abierta INTEGER NOT NULL CHECK(abierta IN (0,1))) STRICT',
  "CREATE TABLE encuesta_lotes (id TEXT PRIMARY KEY, numero INTEGER NOT NULL UNIQUE CHECK(numero>=1), tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional')), emitidos INTEGER NOT NULL CHECK(emitidos>=1), consumidos INTEGER NOT NULL CHECK(consumidos>=0 AND consumidos<=emitidos)) STRICT",
  "CREATE TABLE encuesta_codigos (huella TEXT PRIMARY KEY CHECK(length(huella)=64), lote TEXT NOT NULL, tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional'))) STRICT, WITHOUT ROWID",
  'CREATE TABLE encuesta_recuentos (tipo TEXT NOT NULL, pregunta TEXT NOT NULL, valor TEXT NOT NULL, recuento INTEGER NOT NULL CHECK(recuento>=0), PRIMARY KEY(tipo,pregunta,valor)) STRICT, WITHOUT ROWID',
  'INSERT INTO encuesta_estado VALUES(1,1,1)',
  // Un lote de tres repartido y sin estrenar.
  "INSERT INTO encuesta_lotes VALUES('11111111-1111-4111-8111-111111111111',1,'participante',3,0)",
  "INSERT INTO encuesta_codigos VALUES('" + 'd'.repeat(64) + "','11111111-1111-4111-8111-111111111111','participante')",
  "INSERT INTO encuesta_codigos VALUES('" + 'e'.repeat(64) + "','11111111-1111-4111-8111-111111111111','participante')",
  "INSERT INTO encuesta_codigos VALUES('" + 'f'.repeat(64) + "','11111111-1111-4111-8111-111111111111','participante')",
  'UPDATE publico_estado SET encuesta_version=1 WHERE id=1',
];
/** Las celdas del cuestionario anterior, que el esquema 1 guardaba sin identificarlo. */
const ESCALA = ['1', '2', '3', '4', '5'];
const CELDAS_ANTERIORES = {
  participante: { recorrido: ['completado', 'no_pude_completarlo'], ocupacion: ['si', 'en_parte', 'no'], comprension: ESCALA, utilidad: ESCALA },
  profesional: { claridad: ESCALA, utilidadSesion: ESCALA, confianzaDatos: ESCALA, adecuacionFormacion: ESCALA, valoracionGlobal: ESCALA },
};
/** Una respuesta del cuestionario anterior: completó el recorrido, «sí», comprensión 4 y utilidad 5. */
const SUMADAS = ['recorrido=completado', 'ocupacion=si', 'comprension=4', 'utilidad=5'];
function sembrarRecuentos(sql, conRespuesta) {
  for (const [tipo, preguntas] of Object.entries(CELDAS_ANTERIORES)) {
    for (const [pregunta, valores] of Object.entries(preguntas)) {
      for (const valor of valores) {
        const sumada = conRespuesta && tipo === 'participante' && SUMADAS.includes(pregunta + '=' + valor);
        sql.ejecutar('INSERT INTO encuesta_recuentos VALUES(?,?,?,?)', tipo, pregunta, valor, sumada ? 1 : 0);
      }
    }
  }
}
function sembrarVersion1(sql, conRespuesta) {
  sql.transaccion(() => {
    for (const sentencia of VERSION_1) {
      sql.ejecutar(sentencia);
    }
    sembrarRecuentos(sql, conRespuesta);
    if (conRespuesta) {
      sql.ejecutar("UPDATE encuesta_lotes SET consumidos=1");
      sql.ejecutar("DELETE FROM encuesta_codigos WHERE huella='" + 'f'.repeat(64) + "'");
    }
  });
}
/** Lo que queda de una encuesta del esquema 1 con una respuesta después de intentar prepararla. */
function rechazoDeLaVersion1(sql) {
  sembrarVersion1(sql, true);
  let rechazo = null;
  try {
    sql.transaccion(() => prepararEncuestaSqlite(sql));
  } catch (error) {
    rechazo = error.name;
  }
  return Response.json({
    rechazo,
    version: sql.filas('SELECT version FROM encuesta_estado')[0].version,
    columnas: sql.filas("SELECT name FROM pragma_table_info('encuesta_estado')").map((fila) => fila.name),
    consumidos: sql.filas('SELECT consumidos FROM encuesta_lotes')[0].consumidos,
    celdas: sql.filas('SELECT count(*) AS n FROM encuesta_recuentos')[0].n,
    sumadas: sql.filas('SELECT count(*) AS n FROM encuesta_recuentos WHERE recuento=1')[0].n,
  });
}
function crearPublico(sql) {
  sql.ejecutar('CREATE TABLE publico_estado (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL)');
  sql.ejecutar('INSERT INTO publico_estado VALUES(1,1)');
}
/** Un participante que lo contesta todo, leído por el contrato real como en el punto público. */
const PARTICIPANTE = {
  informe: 'visto', ocupacion: 'si', comprension: 4, confianza: 4, formacion: 5, inscripcion: 'pronto',
  facilidad: 4, dificultad: 'nada', acompanamiento: 'por_mi_cuenta', recomendacion: 'si',
};
const punto = crearPuntoDeEncuesta();
/** Envía una respuesta por el punto público real con el almacén de este objeto durable: [estado HTTP, error]. */
async function enviar(sql, codigo) {
  const peticion = new Request('https://faro.example/encuesta/responder', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ codigo, respuestas: PARTICIPANTE }),
  });
  const almacen = { responder: async (respuesta) => sql.transaccion(() => responderSqlite(sql, respuesta)) };
  const respuesta = await punto(peticion, almacen);
  return [respuesta.status, (await respuesta.json()).error ?? null];
}
/** Las tablas del esquema 4 con el mismo DDL con que las crea la encuesta publicada, antes de los lotes compartidos. */
const VERSION_4 = [
  'ALTER TABLE publico_estado ADD COLUMN encuesta_version INTEGER NOT NULL DEFAULT 0 CHECK(encuesta_version IN (0,1))',
  'CREATE TABLE encuesta_estado (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL CHECK(version=4), cuestionario TEXT NOT NULL CHECK(length(cuestionario) BETWEEN 1 AND 40)) STRICT',
  "CREATE TABLE encuesta_rondas (numero INTEGER PRIMARY KEY CHECK(numero>=1), nombre TEXT NOT NULL CHECK(length(nombre) BETWEEN 1 AND 60), inicio TEXT CHECK(inicio IS NULL OR inicio GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), cierre TEXT CHECK(cierre IS NULL OR cierre GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), abierta INTEGER NOT NULL CHECK(abierta IN (0,1)), CHECK(abierta=0 OR cierre IS NULL)) STRICT",
  'CREATE UNIQUE INDEX encuesta_una_ronda_abierta ON encuesta_rondas(abierta) WHERE abierta=1',
  "CREATE TABLE encuesta_lotes (id TEXT PRIMARY KEY, numero INTEGER NOT NULL UNIQUE CHECK(numero>=1), ronda INTEGER NOT NULL CHECK(ronda>=1), tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional')), emitidos INTEGER NOT NULL CHECK(emitidos>=1), consumidos INTEGER NOT NULL CHECK(consumidos>=0 AND consumidos<=emitidos), nombre TEXT CHECK(nombre IS NULL OR length(nombre) BETWEEN 1 AND 60)) STRICT",
  "CREATE TABLE encuesta_codigos (huella TEXT PRIMARY KEY CHECK(length(huella)=64), lote TEXT NOT NULL, tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional'))) STRICT, WITHOUT ROWID",
  'CREATE TABLE encuesta_recuentos (ronda INTEGER NOT NULL CHECK(ronda>=1), tipo TEXT NOT NULL, pregunta TEXT NOT NULL, valor TEXT NOT NULL, recuento INTEGER NOT NULL CHECK(recuento>=0), PRIMARY KEY(ronda,tipo,pregunta,valor)) STRICT, WITHOUT ROWID',
  "INSERT INTO encuesta_estado VALUES(1,4,'faro-piloto-3')",
  // La primera ronda, cerrada: dos respuestas y ninguna huella, porque cerrar las borra.
  "INSERT INTO encuesta_rondas VALUES(1,'Primera ronda','2026-10-01','2026-10-20',0)",
  "INSERT INTO encuesta_lotes VALUES('44444444-4444-4444-8444-444444444444',1,1,'participante',3,2,'Entitat 1')",
  // La segunda, abierta: una respuesta y los dos códigos sin usar que siembra migracionDelEsquema4.
  "INSERT INTO encuesta_rondas VALUES(2,'Segunda ronda','2026-11-02',NULL,1)",
  "INSERT INTO encuesta_lotes VALUES('55555555-5555-4555-8555-555555555555',2,2,'participante',3,1,'Entitat 2')",
];
/** Todo lo que la migración 4 → 5 debe conservar, en un orden estable. */
function contenidoDelEsquema4(sql) {
  return {
    rondas: sql.filas('SELECT * FROM encuesta_rondas ORDER BY numero'),
    lotes: sql.filas('SELECT id,numero,ronda,tipo,emitidos,consumidos,nombre FROM encuesta_lotes ORDER BY numero'),
    codigos: sql.filas('SELECT * FROM encuesta_codigos ORDER BY huella'),
    recuentos: sql.filas('SELECT * FROM encuesta_recuentos ORDER BY ronda,tipo,pregunta,valor'),
  };
}
async function migracionDelEsquema4(sql) {
  const sinUsar = [codigoNuevo('participante'), codigoNuevo('participante')];
  sql.transaccion(() => {
    crearPublico(sql);
    for (const sentencia of VERSION_4) {
      sql.ejecutar(sentencia);
    }
    for (const codigo of sinUsar) {
      const lote = '55555555-5555-4555-8555-555555555555';
      sql.ejecutar('INSERT INTO encuesta_codigos VALUES(?,?,?)', huellaDelCodigo(codigo), lote, 'participante');
    }
    // Las celdas de cada ronda, con las respuestas de sus lotes ya sumadas.
    for (const [ronda, respuestas] of [[1, 2], [2, 1]]) {
      crearCeldas(sql, ronda);
      for (const celda of leerRespuestas('participante', PARTICIPANTE)) {
        sql.ejecutar(
          'UPDATE encuesta_recuentos SET recuento=? WHERE ronda=? AND tipo=? AND pregunta=? AND valor=?',
          respuestas, ronda, 'participante', celda.pregunta, celda.valor,
        );
      }
    }
    sql.ejecutar('UPDATE publico_estado SET encuesta_version=1 WHERE id=1');
  });
  const antes = contenidoDelEsquema4(sql);
  sql.transaccion(() => prepararEncuestaSqlite(sql));
  const migrado = contenidoDelEsquema4(sql);
  sql.transaccion(() => prepararEncuestaSqlite(sql));
  const repetido = JSON.stringify(contenidoDelEsquema4(sql)) === JSON.stringify(migrado);
  return Response.json({
    antes,
    migrado,
    repetido,
    version: sql.filas('SELECT version FROM encuesta_estado')[0].version,
    columnas: sql.filas("SELECT name FROM pragma_table_info('encuesta_lotes')").map((fila) => fila.name),
    compartidos: sql.filas('SELECT DISTINCT compartido FROM encuesta_lotes').map((fila) => fila.compartido),
    restos: sql.filas("SELECT count(*) AS n FROM sqlite_master WHERE name GLOB '*_nueva'")[0].n,
    usos: [await enviar(sql, sinUsar[0]), await enviar(sql, sinUsar[0])],
    sinUsar: sql.filas('SELECT count(*) AS n FROM encuesta_codigos')[0].n,
  });
}
/** Dos lotes compartidos de 3: uno se agota y el otro se queda a medias al cerrar la ronda. */
async function loteCompartido(sql) {
  crearPublico(sql);
  sql.transaccion(() => prepararEncuestaSqlite(sql));
  const agotado = codigoNuevo('participante');
  const aMedias = codigoNuevo('participante');
  const crear = (id, codigo) =>
    sql.transaccion(
      () => crearLoteSqlite(sql, { id, tipo: 'participante', nombre: 'Grupo', huellas: [huellaDelCodigo(codigo)], respuestasMaximas: 3 }).estado,
    );
  const creados = [crear('66666666-6666-4666-8666-666666666666', agotado), crear('77777777-7777-4777-8777-777777777777', aMedias)];
  const usos = [];
  for (let vez = 0; vez < 4; vez += 1) {
    usos.push(await enviar(sql, agotado));
  }
  const inexistente = await enviar(sql, codigoNuevo('participante'));
  const antesDeCerrar = await enviar(sql, aMedias);
  const lotes = sql.filas('SELECT emitidos,consumidos,compartido FROM encuesta_lotes ORDER BY numero');
  const quedan = sql.filas('SELECT count(*) AS n FROM encuesta_codigos')[0].n;
  const cerrada = sql.transaccion(() => cerrarEncuestaSqlite(sql, '2026-12-09'));
  return Response.json({
    creados,
    usos,
    inexistente,
    antesDeCerrar,
    lotes: lotes.map((fila) => [fila.emitidos, fila.consumidos, fila.compartido]),
    quedan,
    trasCerrar: await enviar(sql, aMedias),
    respuestas: cerrada.recuentos.participante.respuestas,
    sinCodigos: sql.filas('SELECT count(*) AS n FROM encuesta_codigos')[0].n,
  });
}
export class Encuesta {
  constructor(estado) {
    this.estado = estado;
  }
  async fetch(peticion) {
    // El mismo adaptador que usa el objeto durable del producto sobre su almacenamiento.
    const sql = sqlDelObjetoDurable(this.estado.storage);
    const desde = new URL(peticion.url).pathname;
    try {
      if (desde === '/version-1-con-respuestas') {
        return rechazoDeLaVersion1(sql);
      }
      if (desde === '/version-4') {
        return await migracionDelEsquema4(sql);
      }
      if (desde === '/compartido') {
        return await loteCompartido(sql);
      }
      if (desde === '/version-1') {
        sembrarVersion1(sql, false);
      } else {
        crearPublico(sql);
      }
      // Dos preparaciones: la primera crea o migra, la segunda comprueba las columnas de una encuesta ya preparada.
      sql.transaccion(() => prepararEncuestaSqlite(sql));
      sql.transaccion(() => prepararEncuestaSqlite(sql));
      const huellas = ['a', 'b', 'c'].map((letra) => letra.repeat(64));
      const lote = { id: '22222222-2222-4222-8222-222222222222', tipo: 'profesional', nombre: 'Entidad \\u{1D504}', huellas };
      const creado = sql.transaccion(() => crearLoteSqlite(sql, lote));
      const resultados = sql.transaccion(() => leerResultadosSqlite(sql));
      const { version, cuestionario } = sql.filas('SELECT version,cuestionario FROM encuesta_estado')[0];
      const columnas = sql.filas("SELECT name FROM pragma_table_info('encuesta_lotes')").map((fila) => fila.name);
      const sinUsar = sql.filas('SELECT count(*) AS n FROM encuesta_codigos')[0].n;
      const cerrada = sql.transaccion(() => cerrarEncuestaSqlite(sql, '2026-11-23'));
      return Response.json({
        creado: creado.estado,
        ronda: [resultados.ronda.nombre, cerrada.ronda.abierta, cerrada.ronda.cierre],
        lotes: resultados.lotes,
        version,
        cuestionario,
        columnas,
        sinUsar,
        recuentos: cerrada.recuentos.participante,
      });
    } catch (error) {
      return Response.json({ error: String(error && error.message) }, { status: 500 });
    }
  }
}
export default {
  async fetch(peticion, entorno) {
    const objeto = entorno.ENCUESTA.get(entorno.ENCUESTA.idFromName(new URL(peticion.url).pathname));
    return objeto.fetch(peticion);
  },
};
`;

interface Resultado {
  error?: string;
  creado: string;
  ronda: [string, boolean, string | null];
  version: number;
  cuestionario: string;
  columnas: string[];
  lotes: { nombre: string | null; emitidos: number; consumidos: number }[];
  sinUsar: number;
  recuentos: { respuestas: number; preguntas: Record<string, { denominador: number }> };
}
const ESQUEMA_VIGENTE = 5;
const COLUMNAS_DE_LOTES = ['id', 'numero', 'ronda', 'tipo', 'emitidos', 'consumidos', 'nombre', 'compartido'];
const CUESTIONARIO = 'faro-piloto-3';
const NOMBRE = 'Entidad \u{1D504}';
const EMITIDOS = 3;
const ESPERADO = {
  '/nueva': { lotes: [[NOMBRE, EMITIDOS, 0]], sinUsar: EMITIDOS, respuestas: 0, formacion: 0 },
  '/version-1': {
    lotes: [
      [null, EMITIDOS, 0],
      [NOMBRE, EMITIDOS, 0],
    ],
    sinUsar: EMITIDOS + EMITIDOS,
    respuestas: 0,
    formacion: 0,
  },
};
const CELDAS_ANTERIORES = 40;
const SUMADAS = 4;

async function empaquetar(): Promise<string> {
  const { build } = requerir('esbuild') as typeof import('esbuild');
  const salida = await build({
    stdin: { contents: ENTRADA, loader: 'js', resolveDir: fileURLToPath(new URL('../../', import.meta.url)) },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2024',
    write: false,
    logLevel: 'silent',
  });
  return salida.outputFiles[0]?.text ?? '';
}

async function conWorkerd(accion: (pedir: (ruta: string) => Promise<Response>) => Promise<void>): Promise<void> {
  const { Miniflare, convertV4MiniflareOptions } = requerir('miniflare');
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      name: 'encuesta',
      modules: true,
      compatibilityDate: '2026-10-01',
      script: await empaquetar(),
      durableObjects: { ENCUESTA: { className: 'Encuesta', useSQLite: true } },
    }),
  );
  try {
    await accion((ruta) => miniflare.dispatchFetch(`http://localhost${ruta}`));
  } finally {
    await miniflare.dispose();
  }
}

test('workerd admite el esquema de la encuesta: crea, comprueba columnas, migra o se niega y crea un lote', async () => {
  await conWorkerd(async (pedir) => {
    for (const [ruta, esperado] of Object.entries(ESPERADO)) {
      const respuesta = await pedir(ruta);
      const cuerpo = (await respuesta.json()) as Resultado;
      assert.equal(respuesta.status, HTTP_CORRECTO, `${ruta}: ${cuerpo.error ?? ''}`);
      assert.equal(cuerpo.creado, 'creado', ruta);
      assert.equal(cuerpo.version, ESQUEMA_VIGENTE, ruta);
      assert.equal(cuerpo.cuestionario, CUESTIONARIO, ruta);
      assert.deepEqual(cuerpo.columnas, COLUMNAS_DE_LOTES, ruta);
      assert.deepEqual(cuerpo.ronda, ['Piloto Citilab', false, '2026-11-23'], ruta);
      assert.deepEqual(
        {
          lotes: cuerpo.lotes.map((lote) => [lote.nombre, lote.emitidos, lote.consumidos]),
          sinUsar: cuerpo.sinUsar,
          respuestas: cuerpo.recuentos.respuestas,
          formacion: cuerpo.recuentos.preguntas.formacion?.denominador,
        },
        esperado,
        ruta,
      );
    }
    const rechazo = await pedir('/version-1-con-respuestas');
    assert.equal(rechazo.status, HTTP_CORRECTO);
    assert.deepEqual(await rechazo.json(), {
      rechazo: 'CuestionarioConRespuestas',
      version: 1,
      columnas: ['id', 'version', 'abierta'],
      consumidos: 1,
      celdas: CELDAS_ANTERIORES,
      sumadas: SUMADAS,
    });
  });
});

interface ContenidoDelEsquema4 {
  rondas: Record<string, unknown>[];
  lotes: { emitidos: number; consumidos: number }[];
  codigos: Record<string, unknown>[];
  recuentos: { ronda: number; recuento: number }[];
}
type Envio = [number, string | null];
interface Migracion {
  error?: string;
  antes: ContenidoDelEsquema4;
  migrado: ContenidoDelEsquema4;
  repetido: boolean;
  version: number;
  columnas: string[];
  compartidos: number[];
  restos: number;
  usos: Envio[];
  sinUsar: number;
}
const HTTP_CONFLICTO = 409;
const ACEPTADA: Envio = [HTTP_CORRECTO, null];
const RECHAZADA: Envio = [HTTP_CONFLICTO, 'codigo_no_valido'];
const CONSUMIDOS_EN_LA_PRIMERA = 2;
const CONSUMIDOS_EN_LA_SEGUNDA = 1;
const SIN_USAR_DEL_ESQUEMA_4 = 2;
const PRIMERA_RONDA = 1;
const SEGUNDA_RONDA = 2;

test('workerd migra una encuesta publicada del esquema 4 al 5 sin perder rondas, lotes, códigos ni respuestas', async () => {
  await conWorkerd(async (pedir) => {
    const respuesta = await pedir('/version-4');
    const cuerpo = (await respuesta.json()) as Migracion;
    assert.equal(respuesta.status, HTTP_CORRECTO, cuerpo.error ?? '');
    const { antes } = cuerpo;
    const suma = (ronda: number) => antes.recuentos.reduce((n, c) => n + (c.ronda === ronda ? c.recuento : 0), 0);
    assert.equal(antes.rondas.length, SEGUNDA_RONDA);
    assert.deepEqual(
      antes.lotes.map((lote) => [lote.emitidos, lote.consumidos]),
      [
        [EMITIDOS, CONSUMIDOS_EN_LA_PRIMERA],
        [EMITIDOS, CONSUMIDOS_EN_LA_SEGUNDA],
      ],
    );
    assert.equal(antes.codigos.length, SIN_USAR_DEL_ESQUEMA_4);
    assert.ok(suma(SEGUNDA_RONDA) > 0);
    assert.equal(suma(PRIMERA_RONDA), CONSUMIDOS_EN_LA_PRIMERA * suma(SEGUNDA_RONDA));
    assert.deepEqual(cuerpo.migrado, antes);
    assert.equal(cuerpo.repetido, true);
    assert.equal(cuerpo.version, ESQUEMA_VIGENTE);
    assert.deepEqual(cuerpo.columnas, COLUMNAS_DE_LOTES);
    assert.deepEqual(cuerpo.compartidos, [0]);
    assert.equal(cuerpo.restos, 0);
    assert.deepEqual(cuerpo.usos, [ACEPTADA, RECHAZADA]);
    assert.equal(cuerpo.sinUsar, SIN_USAR_DEL_ESQUEMA_4 - 1);
  });
});

interface Compartido {
  error?: string;
  creados: string[];
  usos: Envio[];
  inexistente: Envio;
  antesDeCerrar: Envio;
  lotes: [number, number, number][];
  quedan: number;
  trasCerrar: Envio;
  respuestas: number;
  sinCodigos: number;
}

test('workerd: un lote compartido de 3 admite 3 respuestas, rechaza la cuarta y cerrar la ronda invalida su enlace', async () => {
  await conWorkerd(async (pedir) => {
    const respuesta = await pedir('/compartido');
    const cuerpo = (await respuesta.json()) as Compartido;
    assert.equal(respuesta.status, HTTP_CORRECTO, cuerpo.error ?? '');
    assert.deepEqual(cuerpo.creados, ['creado', 'creado']);
    assert.deepEqual(cuerpo.usos, [ACEPTADA, ACEPTADA, ACEPTADA, RECHAZADA]);
    assert.deepEqual(cuerpo.inexistente, RECHAZADA);
    assert.deepEqual(cuerpo.antesDeCerrar, ACEPTADA);
    assert.deepEqual(cuerpo.lotes, [
      [EMITIDOS, EMITIDOS, 1],
      [EMITIDOS, 1, 1],
    ]);
    assert.equal(cuerpo.quedan, 1);
    assert.deepEqual(cuerpo.trasCerrar, RECHAZADA);
    assert.equal(cuerpo.respuestas, EMITIDOS + 1);
    assert.equal(cuerpo.sinCodigos, 0);
  });
});
