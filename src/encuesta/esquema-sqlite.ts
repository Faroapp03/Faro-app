import type { SqlAccesoPublico, ValorSql } from '../plataforma/acceso-publico/sqlite.ts';
import { NOMBRE_PRIMERA_RONDA } from './contrato.ts';
import { CUESTIONARIO, PREGUNTAS, TIPOS_DE_CODIGO } from './cuestionario.ts';

const TABLAS = [
  'encuesta_estado',
  'encuesta_rondas',
  'encuesta_lotes',
  'encuesta_codigos',
  'encuesta_recuentos',
] as const;
const TABLAS_ANTERIORES = ['encuesta_estado', 'encuesta_lotes', 'encuesta_codigos', 'encuesta_recuentos'] as const;

export class RegistroEncuestaNoValido extends Error {
  override readonly name = 'RegistroEncuestaNoValido';
  constructor() {
    super('Registro de la encuesta no válido');
  }
}
export class CuestionarioConRespuestas extends Error {
  override readonly name = 'CuestionarioConRespuestas';
  constructor() {
    super('La encuesta guardada es de otro cuestionario y ya tiene respuestas');
  }
}
export function exigir(condicion: boolean): asserts condicion {
  if (!condicion) {
    throw new RegistroEncuestaNoValido();
  }
}

export const ESQUEMA = 5;
const ESQUEMAS_SIN_CUESTIONARIO: readonly unknown[] = [1, 2];
const ESQUEMA_SIN_RONDAS = 3;
const ESQUEMA_SIN_COMPARTIDOS = 4;
const ESTADO_SIN_CUESTIONARIO = ['id', 'version', 'abierta'];
const ESTADO_SIN_RONDAS = [...ESTADO_SIN_CUESTIONARIO, 'cuestionario'];
const COLUMNAS: Readonly<Record<(typeof TABLAS)[number], readonly string[]>> = {
  encuesta_estado: ['id', 'version', 'cuestionario'],
  encuesta_rondas: ['numero', 'nombre', 'inicio', 'cierre', 'abierta'],
  encuesta_lotes: ['id', 'numero', 'ronda', 'tipo', 'emitidos', 'consumidos', 'nombre', 'compartido'],
  encuesta_codigos: ['huella', 'lote', 'tipo'],
  encuesta_recuentos: ['ronda', 'tipo', 'pregunta', 'valor', 'recuento'],
};
const COLUMNA_NOMBRE = 'nombre TEXT CHECK(nombre IS NULL OR length(nombre) BETWEEN 1 AND 60)';
const COLUMNAS_SIN_COMPARTIDO = 'id,numero,ronda,tipo,emitidos,consumidos,nombre';
const COLUMNA_COMPARTIDO = 'compartido INTEGER NOT NULL DEFAULT 0 CHECK(compartido IN (0,1))';
const COLUMNA_DIA = (nombre: string) =>
  `${nombre} TEXT CHECK(${nombre} IS NULL OR ${nombre} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')`;
const TABLA_DE_ESTADO = (nombre: string) => `CREATE TABLE ${nombre} (
    id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL CHECK(version=${ESQUEMA}),
    cuestionario TEXT NOT NULL CHECK(length(cuestionario) BETWEEN 1 AND 40)) STRICT`;
const TABLA_DE_LOTES = (nombre: string) => `CREATE TABLE ${nombre} (
    id TEXT PRIMARY KEY, numero INTEGER NOT NULL UNIQUE CHECK(numero>=1), ronda INTEGER NOT NULL CHECK(ronda>=1),
    tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional')), emitidos INTEGER NOT NULL CHECK(emitidos>=1),
    consumidos INTEGER NOT NULL CHECK(consumidos>=0 AND consumidos<=emitidos), ${COLUMNA_NOMBRE},
    ${COLUMNA_COMPARTIDO}) STRICT`;
const TABLA_DE_RECUENTOS = (nombre: string) => `CREATE TABLE ${nombre} (
    ronda INTEGER NOT NULL CHECK(ronda>=1), tipo TEXT NOT NULL, pregunta TEXT NOT NULL, valor TEXT NOT NULL,
    recuento INTEGER NOT NULL CHECK(recuento>=0), PRIMARY KEY(ronda,tipo,pregunta,valor)) STRICT, WITHOUT ROWID`;
function crearTablaDeRondas(sql: SqlAccesoPublico): void {
  sql.ejecutar(`CREATE TABLE encuesta_rondas (
    numero INTEGER PRIMARY KEY CHECK(numero>=1), nombre TEXT NOT NULL CHECK(length(nombre) BETWEEN 1 AND 60),
    ${COLUMNA_DIA('inicio')}, ${COLUMNA_DIA('cierre')}, abierta INTEGER NOT NULL CHECK(abierta IN (0,1)),
    CHECK(abierta=0 OR cierre IS NULL)) STRICT`);
  sql.ejecutar('CREATE UNIQUE INDEX encuesta_una_ronda_abierta ON encuesta_rondas(abierta) WHERE abierta=1');
}

export function crearCeldas(sql: SqlAccesoPublico, ronda: number): void {
  for (const tipo of TIPOS_DE_CODIGO) {
    for (const [pregunta, valores] of Object.entries(PREGUNTAS[tipo])) {
      for (const valor of valores) {
        sql.ejecutar('INSERT INTO encuesta_recuentos VALUES(?,?,?,?,0)', ronda, tipo, pregunta, valor);
      }
    }
  }
}
function crearTablas(sql: SqlAccesoPublico): void {
  sql.ejecutar(TABLA_DE_ESTADO('encuesta_estado'));
  crearTablaDeRondas(sql);
  sql.ejecutar(TABLA_DE_LOTES('encuesta_lotes'));
  sql.ejecutar(`CREATE TABLE encuesta_codigos (
    huella TEXT PRIMARY KEY CHECK(length(huella)=64), lote TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK(tipo IN ('participante','profesional'))) STRICT, WITHOUT ROWID`);
  sql.ejecutar(TABLA_DE_RECUENTOS('encuesta_recuentos'));
  sql.ejecutar('INSERT INTO encuesta_estado (id,version,cuestionario) VALUES(1,?,?)', ESQUEMA, CUESTIONARIO);
  sql.ejecutar('INSERT INTO encuesta_rondas VALUES(1,?,NULL,NULL,1)', NOMBRE_PRIMERA_RONDA);
  crearCeldas(sql, 1);
}
export function prepararEncuestaSqlite(sql: SqlAccesoPublico): void {
  const metadata = sql.filas('SELECT * FROM publico_estado WHERE id=1')[0];
  exigir(metadata !== undefined && metadata.version === 1);
  const encontradas = sql.filas(
    `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${TABLAS.map(() => '?').join(',')})`,
    ...TABLAS,
  );
  if (Object.hasOwn(metadata, 'encuesta_version')) {
    exigir(metadata.encuesta_version === 1);
    const conRondas = encontradas.some((fila) => fila.name === 'encuesta_rondas');
    exigir(encontradas.length === (conRondas ? TABLAS : TABLAS_ANTERIORES).length);
    alinearConElCuestionario(sql);
    exigirColumnas(sql);
    return;
  }
  exigir(encontradas.length === 0);
  sql.ejecutar(
    'ALTER TABLE publico_estado ADD COLUMN encuesta_version INTEGER NOT NULL DEFAULT 0 CHECK(encuesta_version IN (0,1))',
  );
  crearTablas(sql);
  sql.ejecutar('UPDATE publico_estado SET encuesta_version=1 WHERE id=1');
}

function columnasDe(sql: SqlAccesoPublico, tabla: (typeof TABLAS)[number]): unknown[] {
  return sql.filas(`SELECT name FROM pragma_table_info('${tabla}')`).map((fila) => fila.name);
}
function tieneColumnas(sql: SqlAccesoPublico, tabla: (typeof TABLAS)[number], esperadas: readonly string[]): boolean {
  const columnas = columnasDe(sql, tabla);
  return columnas.length === esperadas.length && esperadas.every((columna) => columnas.includes(columna));
}
function exigirColumnas(sql: SqlAccesoPublico): void {
  for (const tabla of TABLAS) {
    exigir(tieneColumnas(sql, tabla, COLUMNAS[tabla]));
  }
}
function estadoGuardado(sql: SqlAccesoPublico): { version: unknown; cuestionario: string | null } {
  if (tieneColumnas(sql, 'encuesta_estado', COLUMNAS.encuesta_estado)) {
    const filas = sql.filas('SELECT version,cuestionario FROM encuesta_estado WHERE id=1');
    const fila = filas[0];
    const version = fila?.version;
    exigir(filas.length === 1 && (version === ESQUEMA || version === ESQUEMA_SIN_COMPARTIDOS));
    exigir(typeof fila?.cuestionario === 'string');
    return { version, cuestionario: fila.cuestionario };
  }
  const conCuestionario = tieneColumnas(sql, 'encuesta_estado', ESTADO_SIN_RONDAS);
  exigir(conCuestionario || tieneColumnas(sql, 'encuesta_estado', ESTADO_SIN_CUESTIONARIO));
  const filas = sql.filas(
    `SELECT version,abierta${conCuestionario ? ',cuestionario' : ''} FROM encuesta_estado WHERE id=1`,
  );
  const fila = filas[0];
  exigir(filas.length === 1 && fila !== undefined && (fila.abierta === 0 || fila.abierta === 1));
  if (!conCuestionario) {
    exigir(ESQUEMAS_SIN_CUESTIONARIO.includes(fila.version));
    return { version: fila.version, cuestionario: null };
  }
  exigir(fila.version === ESQUEMA_SIN_RONDAS && typeof fila.cuestionario === 'string');
  return { version: fila.version, cuestionario: fila.cuestionario };
}
function alinearConElCuestionario(sql: SqlAccesoPublico): void {
  const estado = estadoGuardado(sql);
  const mismoCuestionario = estado.cuestionario === CUESTIONARIO;
  if (estado.version === ESQUEMA && mismoCuestionario) {
    return;
  }
  if (!mismoCuestionario) {
    exigirSinRespuestas(sql);
  }
  if (estado.version === ESQUEMA_SIN_COMPARTIDOS) {
    migrarACompartidos(sql);
  } else if (estado.version !== ESQUEMA) {
    migrarARondas(sql);
  }
  if (!mismoCuestionario) {
    sql.ejecutar('DELETE FROM encuesta_recuentos');
    for (const fila of sql.filas('SELECT numero FROM encuesta_rondas ORDER BY numero')) {
      exigir(typeof fila.numero === 'number');
      crearCeldas(sql, fila.numero);
    }
    sql.ejecutar('UPDATE encuesta_estado SET cuestionario=? WHERE id=1', CUESTIONARIO);
  }
}
function exigirSinRespuestas(sql: SqlAccesoPublico): void {
  exigir(columnasDe(sql, 'encuesta_lotes').includes('consumidos'));
  exigir(columnasDe(sql, 'encuesta_recuentos').includes('recuento'));
  const usados = sql.filas('SELECT count(*) AS n FROM encuesta_lotes WHERE consumidos<>0')[0]?.n;
  const sumados = sql.filas('SELECT count(*) AS n FROM encuesta_recuentos WHERE recuento<>0')[0]?.n;
  exigir(typeof usados === 'number' && typeof sumados === 'number');
  if (usados !== 0 || sumados !== 0) {
    throw new CuestionarioConRespuestas();
  }
}
interface Rehecha {
  readonly tabla: string;
  readonly crear: (nombre: string) => string;
  readonly seleccion: string;
  readonly valores?: readonly ValorSql[];
}
function rehacer(sql: SqlAccesoPublico, { tabla, crear, seleccion, valores = [] }: Rehecha): void {
  const nueva = `${tabla}_nueva`;
  exigir(sql.filas('SELECT 1 FROM sqlite_master WHERE name=?', nueva).length === 0);
  sql.ejecutar(crear(nueva));
  sql.ejecutar(`INSERT INTO ${nueva} ${seleccion}`, ...valores);
  sql.ejecutar(`DROP TABLE ${tabla}`);
  sql.ejecutar(`ALTER TABLE ${nueva} RENAME TO ${tabla}`);
}
function migrarARondas(sql: SqlAccesoPublico): void {
  const abierta = sql.filas('SELECT abierta FROM encuesta_estado WHERE id=1')[0]?.abierta;
  exigir(abierta === 0 || abierta === 1);
  if (!columnasDe(sql, 'encuesta_lotes').includes('nombre')) {
    sql.ejecutar(`ALTER TABLE encuesta_lotes ADD COLUMN ${COLUMNA_NOMBRE}`);
  }
  crearTablaDeRondas(sql);
  sql.ejecutar('INSERT INTO encuesta_rondas VALUES(1,?,NULL,NULL,?)', NOMBRE_PRIMERA_RONDA, abierta);
  rehacer(sql, {
    tabla: 'encuesta_lotes',
    crear: TABLA_DE_LOTES,
    seleccion: `(${COLUMNAS_SIN_COMPARTIDO}) SELECT id,numero,1,tipo,emitidos,consumidos,nombre FROM encuesta_lotes`,
  });
  rehacer(sql, {
    tabla: 'encuesta_recuentos',
    crear: TABLA_DE_RECUENTOS,
    seleccion: '(ronda,tipo,pregunta,valor,recuento) SELECT 1,tipo,pregunta,valor,recuento FROM encuesta_recuentos',
  });
  const cuestionario = columnasDe(sql, 'encuesta_estado').includes('cuestionario') ? 'cuestionario' : '?';
  rehacer(sql, {
    tabla: 'encuesta_estado',
    crear: TABLA_DE_ESTADO,
    seleccion: `(id,version,cuestionario) SELECT id,?,${cuestionario} FROM encuesta_estado`,
    valores: cuestionario === '?' ? [ESQUEMA, CUESTIONARIO] : [ESQUEMA],
  });
}
function migrarACompartidos(sql: SqlAccesoPublico): void {
  exigir(tieneColumnas(sql, 'encuesta_lotes', COLUMNAS_SIN_COMPARTIDO.split(',')));
  rehacer(sql, {
    tabla: 'encuesta_lotes',
    crear: TABLA_DE_LOTES,
    seleccion: `(${COLUMNAS_SIN_COMPARTIDO}) SELECT ${COLUMNAS_SIN_COMPARTIDO} FROM encuesta_lotes`,
  });
  rehacer(sql, {
    tabla: 'encuesta_estado',
    crear: TABLA_DE_ESTADO,
    seleccion: '(id,version,cuestionario) SELECT id,?,cuestionario FROM encuesta_estado',
    valores: [ESQUEMA],
  });
}
