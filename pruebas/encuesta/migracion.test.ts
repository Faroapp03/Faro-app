import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { codigoNuevo, huellaDelCodigo } from '../../src/encuesta/codigos.ts';
import { CUESTIONARIO, PREGUNTAS } from '../../src/encuesta/cuestionario.ts';
import {
  CuestionarioConRespuestas,
  prepararEncuestaSqlite,
  RegistroEncuestaNoValido,
} from '../../src/encuesta/esquema-sqlite.ts';
import { crearPuntoDeEncuesta } from '../../src/encuesta/punto-publico.ts';
import type { SqlAccesoPublico, ValorSql } from '../../src/plataforma/acceso-publico/sqlite.ts';
import { envio, montarEncuesta, PARTICIPANTE_COMPLETO } from './montaje.ts';

const ESQUEMA_VIGENTE = 5;
const ESCALA = ['1', '2', '3', '4', '5'];
const CELDAS_ANTERIORES: Record<string, Record<string, readonly string[]>> = {
  participante: {
    recorrido: ['completado', 'no_pude_completarlo'],
    ocupacion: ['si', 'en_parte', 'no'],
    comprension: ESCALA,
    utilidad: ESCALA,
  },
  profesional: {
    claridad: ESCALA,
    utilidadSesion: ESCALA,
    confianzaDatos: ESCALA,
    adecuacionFormacion: ESCALA,
    valoracionGlobal: ESCALA,
  },
};
const RESPUESTA_ANTERIOR = ['recorrido=completado', 'ocupacion=si', 'comprension=4', 'utilidad=5'];

interface Siembra {
  readonly version: 1 | 2;
  readonly codigos: readonly string[];
  readonly consumidos?: number;
  readonly conRecuentos?: boolean;
  readonly conNombre?: boolean;
}
function sembrarCeldasAnteriores(db: DatabaseSync, conRecuentos: boolean) {
  const celda = db.prepare('INSERT INTO encuesta_recuentos VALUES(?,?,?,?)');
  for (const [tipo, preguntas] of Object.entries(CELDAS_ANTERIORES)) {
    for (const [pregunta, valores] of Object.entries(preguntas)) {
      for (const valor of valores) {
        const sumada = conRecuentos && tipo === 'participante' && RESPUESTA_ANTERIOR.includes(`${pregunta}=${valor}`);
        celda.run(tipo, pregunta, valor, sumada ? 1 : 0);
      }
    }
  }
}
function sembrarAnterior(db: DatabaseSync, siembra: Siembra): string {
  const { version, codigos, consumidos = 0, conRecuentos = false } = siembra;
  const conNombre = siembra.conNombre ?? version === 2;
  db.exec(`ALTER TABLE publico_estado ADD COLUMN encuesta_version INTEGER NOT NULL DEFAULT 0
    CHECK(encuesta_version IN (0,1))`);
  db.exec(`CREATE TABLE encuesta_estado (
    id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL CHECK(version=${version}),
    abierta INTEGER NOT NULL CHECK(abierta IN (0,1))) STRICT`);
  db.exec(`CREATE TABLE encuesta_lotes (
    id TEXT PRIMARY KEY, numero INTEGER NOT NULL UNIQUE CHECK(numero>=1),
    tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional')), emitidos INTEGER NOT NULL CHECK(emitidos>=1),
    consumidos INTEGER NOT NULL CHECK(consumidos>=0 AND consumidos<=emitidos)${conNombre ? ', nombre TEXT' : ''}) STRICT`);
  db.exec(`CREATE TABLE encuesta_codigos (
    huella TEXT PRIMARY KEY CHECK(length(huella)=64), lote TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional'))) STRICT, WITHOUT ROWID`);
  db.exec(`CREATE TABLE encuesta_recuentos (
    tipo TEXT NOT NULL, pregunta TEXT NOT NULL, valor TEXT NOT NULL, recuento INTEGER NOT NULL CHECK(recuento>=0),
    PRIMARY KEY(tipo,pregunta,valor)) STRICT, WITHOUT ROWID`);
  db.exec(`INSERT INTO encuesta_estado VALUES(1,${version},1)`);
  sembrarCeldasAnteriores(db, conRecuentos);
  const lote = crypto.randomUUID();
  db.prepare('INSERT INTO encuesta_lotes (id,numero,tipo,emitidos,consumidos) VALUES(?,1,?,?,?)').run(
    lote,
    'participante',
    codigos.length + consumidos,
    consumidos,
  );
  for (const codigo of codigos) {
    db.prepare('INSERT INTO encuesta_codigos VALUES(?,?,?)').run(huellaDelCodigo(codigo), lote, 'participante');
  }
  db.exec('UPDATE publico_estado SET encuesta_version=1 WHERE id=1');
  return lote;
}
function sqlDe(db: DatabaseSync): SqlAccesoPublico {
  return {
    filas: (sentencia: string, ...valores: ValorSql[]) => db.prepare(sentencia).all(...valores) as never,
    ejecutar: (sentencia: string, ...valores: ValorSql[]) => {
      db.prepare(sentencia).run(...valores);
    },
    transaccion: <T>(accion: () => T): T => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const resultado = accion();
        db.exec('COMMIT');
        return resultado;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
const preparar = (db: DatabaseSync) => sqlDe(db).transaccion(() => prepararEncuestaSqlite(sqlDe(db)));
const columnas = (db: DatabaseSync, tabla: string) =>
  (db.prepare(`SELECT name FROM pragma_table_info('${tabla}')`).all() as { name: string }[]).map((c) => c.name);
function volcadoDeLaEncuesta(db: DatabaseSync): string {
  const objetos = db
    .prepare(
      "SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'encuesta%' OR name='publico_estado' ORDER BY name",
    )
    .all() as { type: string; name: string; sql: string }[];
  return JSON.stringify(
    objetos.map(({ type, name, sql }) => ({
      sql,
      filas: type === 'table' ? db.prepare(`SELECT * FROM "${name}" ORDER BY 1,2`).all() : [],
    })),
  );
}
function celdasGuardadas(db: DatabaseSync): string[] {
  const filas = db.prepare('SELECT tipo,pregunta,valor,recuento FROM encuesta_recuentos').all() as {
    tipo: string;
    pregunta: string;
    valor: string;
    recuento: number;
  }[];
  assert.ok(filas.every((f) => f.recuento === 0));
  return filas.map((f) => `${f.tipo}.${f.pregunta}=${f.valor}`).sort();
}
const CELDAS_VIGENTES = Object.entries(PREGUNTAS)
  .flatMap(([tipo, preguntas]) =>
    Object.entries(preguntas).flatMap(([pregunta, valores]) => valores.map((v) => `${tipo}.${pregunta}=${v}`)),
  )
  .sort();

for (const version of [1, 2] as const) {
  test(`una encuesta del esquema ${version} sin estrenar pasa al cuestionario vigente sin perder lotes ni códigos`, async () => {
    const db = new DatabaseSync(':memory:');
    try {
      const montaje = await montarEncuesta(db);
      const codigos = [codigoNuevo('participante'), codigoNuevo('participante'), codigoNuevo('participante')];
      const lote = sembrarAnterior(db, { version, codigos });
      const leidos = await montaje.panel('encuesta/resultados', montaje.token);
      assert.equal(leidos.status, ESTADO_HTTP.correcto);
      const { encuesta } = (await leidos.json()) as { encuesta: Record<string, unknown> };
      assert.equal(encuesta.cuestionario, CUESTIONARIO);
      assert.deepEqual(encuesta.lotes, [
        { id: lote, numero: 1, tipo: 'participante', nombre: null, emitidos: 3, consumidos: 0, sinUsar: 3 },
      ]);
      assert.deepEqual(
        { ...db.prepare('SELECT version,cuestionario FROM encuesta_estado').get() },
        {
          version: ESQUEMA_VIGENTE,
          cuestionario: CUESTIONARIO,
        },
      );
      assert.deepEqual(columnas(db, 'encuesta_lotes'), [
        'id',
        'numero',
        'ronda',
        'tipo',
        'emitidos',
        'consumidos',
        'nombre',
        'compartido',
      ]);
      assert.deepEqual(
        db
          .prepare('SELECT numero,nombre,inicio,cierre,abierta FROM encuesta_rondas')
          .all()
          .map((fila) => ({ ...fila })),
        [{ numero: 1, nombre: 'Piloto Citilab', inicio: null, cierre: null, abierta: 1 }],
      );
      assert.deepEqual(celdasGuardadas(db), CELDAS_VIGENTES);
      const punto = crearPuntoDeEncuesta();
      const respuesta = await punto(envio({ codigo: codigos[0], respuestas: PARTICIPANTE_COMPLETO }), montaje.encuesta);
      assert.equal(respuesta.status, ESTADO_HTTP.correcto);
    } finally {
      db.close();
    }
  });
}

const CON_RESPUESTAS = [
  { caso: 'un código consumido y su respuesta sumada', version: 1, consumidos: 1, conRecuentos: true },
  { caso: 'un código consumido y su respuesta sumada', version: 2, consumidos: 1, conRecuentos: true },
  { caso: 'un código consumido sin recuentos', version: 2, consumidos: 1, conRecuentos: false },
  { caso: 'una celda sumada sin códigos consumidos', version: 2, consumidos: 0, conRecuentos: true },
] as const;
for (const { caso, version, consumidos, conRecuentos } of CON_RESPUESTAS) {
  test(`una encuesta del esquema ${version} con ${caso} se niega a cambiar de cuestionario y no toca nada`, async () => {
    const db = new DatabaseSync(':memory:');
    try {
      const montaje = await montarEncuesta(db);
      const codigos = [codigoNuevo('participante'), codigoNuevo('participante')];
      sembrarAnterior(db, { version, codigos, consumidos, conRecuentos });
      const antes = volcadoDeLaEncuesta(db);
      assert.throws(() => preparar(db), CuestionarioConRespuestas);
      assert.equal(volcadoDeLaEncuesta(db), antes);
      for (const [ruta, cuerpo] of [
        ['encuesta/resultados', {}],
        ['encuesta/cerrar', {}],
        ['encuesta/crear-lote', { tipo: 'participante', cantidad: 3, nombre: 'Entidad' }],
      ] as const) {
        const rechazo = await montaje.panel(ruta, montaje.token, cuerpo);
        assert.equal(rechazo.status, ESTADO_HTTP.conflicto, ruta);
        assert.deepEqual(await rechazo.json(), { error: 'cuestionario_anterior' }, ruta);
      }
      const punto = crearPuntoDeEncuesta();
      const respuesta = await punto(envio({ codigo: codigos[0], respuestas: PARTICIPANTE_COMPLETO }), montaje.encuesta);
      assert.equal(respuesta.status, ESTADO_HTTP.noDisponible);
      assert.equal(volcadoDeLaEncuesta(db), antes);
    } finally {
      db.close();
    }
  });
}

test('una encuesta del esquema vigente con otro cuestionario rehace sus celdas solo si no tiene respuestas', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    assert.equal((await montaje.panel('encuesta/resultados', montaje.token)).status, ESTADO_HTTP.correcto);
    db.exec("UPDATE encuesta_estado SET cuestionario='faro-piloto-otro'");
    db.exec("INSERT INTO encuesta_recuentos VALUES(1,'participante','sobrante','x',0)");
    preparar(db);
    assert.equal(db.prepare('SELECT cuestionario FROM encuesta_estado').get()?.cuestionario, CUESTIONARIO);
    assert.deepEqual(celdasGuardadas(db), CELDAS_VIGENTES);
    db.exec("UPDATE encuesta_estado SET cuestionario='faro-piloto-otro'");
    db.exec("UPDATE encuesta_recuentos SET recuento=1 WHERE pregunta='informe' AND valor='sin_ver'");
    const antes = volcadoDeLaEncuesta(db);
    assert.throws(() => preparar(db), CuestionarioConRespuestas);
    assert.equal(volcadoDeLaEncuesta(db), antes);
  } finally {
    db.close();
  }
});

test('una encuesta cuyas tablas no tienen las columnas de su versión no se da por buena', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    assert.equal((await montaje.panel('encuesta/resultados', montaje.token)).status, ESTADO_HTTP.correcto);
    db.exec('ALTER TABLE encuesta_lotes DROP COLUMN nombre');
    const leidos = await montaje.panel('encuesta/resultados', montaje.token);
    assert.notEqual(leidos.status, ESTADO_HTTP.correcto);
  } finally {
    db.close();
  }
});

test('un almacén de ensayo del esquema 1 con la columna del nombre ya puesta pasa sin un error crudo de SQLite', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    const codigos = [codigoNuevo('participante'), codigoNuevo('participante'), codigoNuevo('participante')];
    sembrarAnterior(db, { version: 1, codigos, conNombre: true });
    preparar(db);
    assert.equal(db.prepare('SELECT version FROM encuesta_estado').get()?.version, ESQUEMA_VIGENTE);
    const punto = crearPuntoDeEncuesta();
    const respuesta = await punto(envio({ codigo: codigos[1], respuestas: PARTICIPANTE_COMPLETO }), montaje.encuesta);
    assert.equal(respuesta.status, ESTADO_HTTP.correcto);
  } finally {
    db.close();
  }
});

test('un resto de una migración a medias bloquea la encuesta sin un error crudo de SQLite', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    sembrarAnterior(db, { version: 1, codigos: [codigoNuevo('participante'), codigoNuevo('participante')] });
    db.exec('CREATE TABLE encuesta_estado_nueva (id INTEGER)');
    assert.throws(() => preparar(db), RegistroEncuestaNoValido);
    const punto = crearPuntoDeEncuesta();
    const respuesta = await punto(
      envio({ codigo: codigoNuevo('participante'), respuestas: PARTICIPANTE_COMPLETO }),
      montaje.encuesta,
    );
    assert.equal(respuesta.status, ESTADO_HTTP.noDisponible);
    assert.equal(db.prepare('SELECT version FROM encuesta_estado').get()?.version, 1);
  } finally {
    db.close();
  }
});

const ESTADOS_DEFECTUOSOS = [
  { caso: 'sin version', tabla: '(id INTEGER PRIMARY KEY, abierta INTEGER)', fila: '(1,1)' },
  { caso: 'sin abierta', tabla: '(id INTEGER PRIMARY KEY, version INTEGER)', fila: '(1,1)' },
  {
    caso: 'abierta fuera de lo admitido',
    tabla: '(id INTEGER PRIMARY KEY, version INTEGER, abierta INTEGER)',
    fila: '(1,1,7)',
  },
  {
    caso: 'con una versión que no existe',
    tabla: '(id INTEGER PRIMARY KEY, version INTEGER, abierta INTEGER)',
    fila: '(1,9,1)',
  },
];
for (const { caso, tabla, fila } of ESTADOS_DEFECTUOSOS) {
  test(`una tabla de estado ${caso} bloquea la encuesta con su error propio, no con uno de SQLite`, async () => {
    const db = new DatabaseSync(':memory:');
    try {
      await montarEncuesta(db);
      sembrarAnterior(db, { version: 1, codigos: [codigoNuevo('participante'), codigoNuevo('participante')] });
      db.exec('DROP TABLE encuesta_estado');
      db.exec(`CREATE TABLE encuesta_estado ${tabla}`);
      db.exec(`INSERT INTO encuesta_estado VALUES ${fila}`);
      assert.throws(() => preparar(db), RegistroEncuestaNoValido);
      assert.equal(
        db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='encuesta_estado_nueva'").get()?.n,
        0,
      );
    } finally {
      db.close();
    }
  });
}

interface RondaSembrada {
  readonly numero: number;
  readonly lote: string;
  readonly sinUsar: readonly string[];
  readonly consumidos: number;
}
function crearTablasDelEsquema4(db: DatabaseSync): void {
  db.exec(`ALTER TABLE publico_estado ADD COLUMN encuesta_version INTEGER NOT NULL DEFAULT 0
    CHECK(encuesta_version IN (0,1))`);
  db.exec(`CREATE TABLE encuesta_estado (
    id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL CHECK(version=4),
    cuestionario TEXT NOT NULL CHECK(length(cuestionario) BETWEEN 1 AND 40)) STRICT`);
  db.exec(`CREATE TABLE encuesta_rondas (
    numero INTEGER PRIMARY KEY CHECK(numero>=1), nombre TEXT NOT NULL CHECK(length(nombre) BETWEEN 1 AND 60),
    inicio TEXT CHECK(inicio IS NULL OR inicio GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    cierre TEXT CHECK(cierre IS NULL OR cierre GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    abierta INTEGER NOT NULL CHECK(abierta IN (0,1)), CHECK(abierta=0 OR cierre IS NULL)) STRICT`);
  db.exec('CREATE UNIQUE INDEX encuesta_una_ronda_abierta ON encuesta_rondas(abierta) WHERE abierta=1');
  db.exec(`CREATE TABLE encuesta_lotes (
    id TEXT PRIMARY KEY, numero INTEGER NOT NULL UNIQUE CHECK(numero>=1), ronda INTEGER NOT NULL CHECK(ronda>=1),
    tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional')), emitidos INTEGER NOT NULL CHECK(emitidos>=1),
    consumidos INTEGER NOT NULL CHECK(consumidos>=0 AND consumidos<=emitidos),
    nombre TEXT CHECK(nombre IS NULL OR length(nombre) BETWEEN 1 AND 60)) STRICT`);
  db.exec(`CREATE TABLE encuesta_codigos (
    huella TEXT PRIMARY KEY CHECK(length(huella)=64), lote TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional'))) STRICT, WITHOUT ROWID`);
  db.exec(`CREATE TABLE encuesta_recuentos (
    ronda INTEGER NOT NULL CHECK(ronda>=1), tipo TEXT NOT NULL, pregunta TEXT NOT NULL, valor TEXT NOT NULL,
    recuento INTEGER NOT NULL CHECK(recuento>=0), PRIMARY KEY(ronda,tipo,pregunta,valor)) STRICT, WITHOUT ROWID`);
  db.prepare('INSERT INTO encuesta_estado VALUES(1,4,?)').run(CUESTIONARIO);
}
function sembrarRonda(db: DatabaseSync, { numero, lote, sinUsar, consumidos }: RondaSembrada): void {
  db.prepare('INSERT INTO encuesta_lotes VALUES(?,?,?,?,?,?,?)').run(
    lote,
    numero,
    numero,
    'participante',
    sinUsar.length + consumidos,
    consumidos,
    `Entitat ${numero}`,
  );
  for (const codigo of sinUsar) {
    db.prepare('INSERT INTO encuesta_codigos VALUES(?,?,?)').run(huellaDelCodigo(codigo), lote, 'participante');
  }
  const celda = db.prepare('INSERT INTO encuesta_recuentos VALUES(?,?,?,?,?)');
  for (const [tipo, preguntas] of Object.entries(PREGUNTAS)) {
    for (const [pregunta, valores] of Object.entries(preguntas)) {
      for (const valor of valores) {
        const elegido = tipo === 'participante' && String(Reflect.get(PARTICIPANTE_COMPLETO, pregunta)) === valor;
        celda.run(numero, tipo, pregunta, valor, elegido ? consumidos : 0);
      }
    }
  }
}
const CONSUMIDOS_EN_LA_PRIMERA = 2;
const CONSUMIDOS_EN_LA_SEGUNDA = 1;
function sembrarEsquema4(db: DatabaseSync, sinUsar: readonly string[]): void {
  crearTablasDelEsquema4(db);
  db.exec("INSERT INTO encuesta_rondas VALUES(1,'Primera ronda','2026-10-01','2026-10-20',0)");
  db.exec("INSERT INTO encuesta_rondas VALUES(2,'Segunda ronda','2026-11-02',NULL,1)");
  sembrarRonda(db, {
    numero: 1,
    lote: '44444444-4444-4444-8444-444444444444',
    sinUsar: [],
    consumidos: CONSUMIDOS_EN_LA_PRIMERA,
  });
  sembrarRonda(db, {
    numero: 2,
    lote: '55555555-5555-4555-8555-555555555555',
    sinUsar,
    consumidos: CONSUMIDOS_EN_LA_SEGUNDA,
  });
  db.exec('UPDATE publico_estado SET encuesta_version=1 WHERE id=1');
}
const filas = (db: DatabaseSync, sentencia: string) =>
  db
    .prepare(sentencia)
    .all()
    .map((fila) => ({ ...fila }));
function contenidoDelEsquema4(db: DatabaseSync) {
  return {
    rondas: filas(db, 'SELECT * FROM encuesta_rondas ORDER BY numero'),
    lotes: filas(db, 'SELECT id,numero,ronda,tipo,emitidos,consumidos,nombre FROM encuesta_lotes ORDER BY numero'),
    codigos: filas(db, 'SELECT * FROM encuesta_codigos ORDER BY huella'),
    recuentos: filas(db, 'SELECT * FROM encuesta_recuentos ORDER BY ronda,tipo,pregunta,valor'),
  };
}

test('una encuesta del esquema 4 pasa al 5 con sus rondas, lotes, códigos sin usar y respuestas, todos por persona', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const montaje = await montarEncuesta(db);
    const sinUsar = [codigoNuevo('participante'), codigoNuevo('participante')];
    sembrarEsquema4(db, sinUsar);
    const antes = contenidoDelEsquema4(db);
    preparar(db);
    assert.equal(db.prepare('SELECT version FROM encuesta_estado').get()?.version, ESQUEMA_VIGENTE);
    assert.deepEqual(columnas(db, 'encuesta_lotes'), [
      'id',
      'numero',
      'ronda',
      'tipo',
      'emitidos',
      'consumidos',
      'nombre',
      'compartido',
    ]);
    assert.deepEqual(contenidoDelEsquema4(db), antes);
    assert.deepEqual(filas(db, 'SELECT DISTINCT compartido FROM encuesta_lotes'), [{ compartido: 0 }]);
    const migrada = volcadoDeLaEncuesta(db);
    preparar(db);
    assert.equal(volcadoDeLaEncuesta(db), migrada);
    const leidos = await montaje.panel('encuesta/resultados', montaje.token);
    assert.equal(leidos.status, ESTADO_HTTP.correcto);
    const { encuesta } = (await leidos.json()) as { encuesta: { lotes: Record<string, unknown>[] } };
    assert.deepEqual(
      encuesta.lotes.map(({ emitidos, consumidos, sinUsar: quedan }) => [emitidos, consumidos, quedan]),
      [[sinUsar.length + CONSUMIDOS_EN_LA_SEGUNDA, CONSUMIDOS_EN_LA_SEGUNDA, sinUsar.length]],
    );
    const punto = crearPuntoDeEncuesta();
    const responder = (codigo: string) => punto(envio({ codigo, respuestas: PARTICIPANTE_COMPLETO }), montaje.encuesta);
    assert.equal((await responder(sinUsar[0] ?? '')).status, ESTADO_HTTP.correcto);
    assert.equal((await responder(sinUsar[0] ?? '')).status, ESTADO_HTTP.conflicto);
    assert.equal(db.prepare('SELECT count(*) AS n FROM encuesta_codigos').get()?.n, 1);
  } finally {
    db.close();
  }
});

test('una encuesta del esquema 4 cuyos lotes no tienen sus columnas se bloquea sin tocar nada', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    await montarEncuesta(db);
    sembrarEsquema4(db, [codigoNuevo('participante')]);
    db.exec('ALTER TABLE encuesta_lotes DROP COLUMN nombre');
    const antes = volcadoDeLaEncuesta(db);
    assert.throws(() => preparar(db), RegistroEncuestaNoValido);
    assert.equal(volcadoDeLaEncuesta(db), antes);
  } finally {
    db.close();
  }
});
