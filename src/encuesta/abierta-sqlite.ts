import { MS_POR_MINUTO, MS_POR_SEGUNDO } from '../comun/tiempo.ts';
import type { SqlAccesoPublico } from '../plataforma/acceso-publico/sqlite.ts';
import { type Celda, entero, leerRecuentosTipo, type RecuentosTipo } from './contrato.ts';
import type { CambioAbierta, ControlAbierta, EnvioAbierto } from './contrato-abierta.ts';
import { CUESTIONARIO, PREGUNTAS, resumenDe } from './cuestionario.ts';
import { exigir } from './esquema-sqlite.ts';

export const MAX_ENVIOS_ABIERTOS_POR_MINUTO = 10;
export const RESPUESTAS_POR_PUBLICACION = 10;

function existe(sql: SqlAccesoPublico, nombre: string): boolean {
  return sql.filas("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", nombre).length === 1;
}

function leerControl(sql: SqlAccesoPublico): ControlAbierta {
  if (!existe(sql, 'encuesta_abierta_control')) {
    return { habilitada: true, revision: 0 };
  }
  const fila = sql.filas('SELECT habilitada,revision FROM encuesta_abierta_control WHERE id=1')[0];
  exigir(fila !== undefined && (fila.habilitada === 0 || fila.habilitada === 1) && entero(fila.revision));
  return { habilitada: fila.habilitada === 1, revision: fila.revision };
}

function cuestionarioVigente(sql: SqlAccesoPublico): boolean {
  return (
    !existe(sql, 'encuesta_abierta_estado') ||
    sql.filas('SELECT cuestionario FROM encuesta_abierta_estado WHERE id=1')[0]?.cuestionario === CUESTIONARIO
  );
}

export function abiertaDisponibleSqlite(sql: SqlAccesoPublico): boolean {
  return leerControl(sql).habilitada && cuestionarioVigente(sql);
}

function sembrarRecuentos(sql: SqlAccesoPublico) {
  for (const [pregunta, opciones] of Object.entries(PREGUNTAS.participante)) {
    for (const valor of opciones) {
      sql.ejecutar('INSERT INTO encuesta_abierta_recuentos VALUES(?,?,0,0)', pregunta, valor);
    }
  }
}

function preparar(sql: SqlAccesoPublico) {
  sql.ejecutar(`CREATE TABLE IF NOT EXISTS encuesta_abierta_estado (
    id INTEGER PRIMARY KEY CHECK(id=1), cuestionario TEXT NOT NULL, minuto INTEGER NOT NULL,
    envios INTEGER NOT NULL, pendientes INTEGER NOT NULL, publicadas INTEGER NOT NULL
  ) STRICT`);
  sql.ejecutar(`CREATE TABLE IF NOT EXISTS encuesta_abierta_recuentos (
    pregunta TEXT NOT NULL, valor TEXT NOT NULL, pendientes INTEGER NOT NULL, publicadas INTEGER NOT NULL,
    PRIMARY KEY (pregunta, valor)
  ) STRICT, WITHOUT ROWID`);
  const estado = sql.filas(
    'SELECT cuestionario,minuto,envios,pendientes,publicadas FROM encuesta_abierta_estado WHERE id=1',
  )[0];
  if (estado === undefined) {
    sql.ejecutar('INSERT INTO encuesta_abierta_estado VALUES(1,?,0,0,0,0)', CUESTIONARIO);
    sembrarRecuentos(sql);
    return { minuto: 0, envios: 0, pendientes: 0, publicadas: 0 };
  }
  const { minuto, envios, pendientes, publicadas } = estado;
  exigir(
    estado.cuestionario === CUESTIONARIO &&
      entero(minuto) &&
      entero(envios) &&
      entero(pendientes) &&
      entero(publicadas),
  );
  return { minuto, envios, pendientes, publicadas };
}

export function responderAbiertaSqlite(
  sql: SqlAccesoPublico,
  celdas: readonly Celda[],
  ahora = Date.now(),
): EnvioAbierto {
  if (!abiertaDisponibleSqlite(sql)) {
    return { estado: 'oculta' };
  }
  const estado = preparar(sql);
  const minuto = Math.max(estado.minuto, Math.floor(ahora / MS_POR_MINUTO));
  const envios = minuto === estado.minuto ? estado.envios : 0;
  if (envios >= MAX_ENVIOS_ABIERTOS_POR_MINUTO) {
    const espera = Math.min(60, Math.max(1, Math.ceil(((minuto + 1) * MS_POR_MINUTO - ahora) / MS_POR_SEGUNDO)));
    return { estado: 'limitada', espera };
  }
  for (const { pregunta, valor } of celdas) {
    exigir(
      sql.filas('SELECT 1 FROM encuesta_abierta_recuentos WHERE pregunta=? AND valor=?', pregunta, valor).length === 1,
    );
    sql.ejecutar(
      'UPDATE encuesta_abierta_recuentos SET pendientes=pendientes+1 WHERE pregunta=? AND valor=?',
      pregunta,
      valor,
    );
  }
  const pendientes = estado.pendientes + 1;
  const publicar = pendientes === RESPUESTAS_POR_PUBLICACION;
  if (publicar) {
    sql.ejecutar('UPDATE encuesta_abierta_recuentos SET publicadas=publicadas+pendientes, pendientes=0');
  }
  sql.ejecutar(
    'UPDATE encuesta_abierta_estado SET minuto=?,envios=?,pendientes=?,publicadas=? WHERE id=1',
    minuto,
    envios + 1,
    publicar ? 0 : pendientes,
    estado.publicadas + (publicar ? pendientes : 0),
  );
  return { estado: 'registrada' };
}

function recuentos(sql: SqlAccesoPublico): RecuentosTipo {
  const { publicadas } = preparar(sql);
  const filas = sql.filas('SELECT pregunta,valor,publicadas FROM encuesta_abierta_recuentos');
  const preguntas = Object.fromEntries(
    Object.entries(PREGUNTAS.participante).map(([pregunta, opciones]) => {
      const valores: Record<string, number> = {};
      for (const valor of opciones) {
        const recuento = filas.find((fila) => fila.pregunta === pregunta && fila.valor === valor)?.publicadas;
        exigir(entero(recuento));
        valores[valor] = recuento;
      }
      return [
        pregunta,
        {
          denominador: Object.values(valores).reduce((suma, n) => suma + n, 0),
          valores,
          escala: resumenDe('participante', pregunta, valores).escala,
          meta: null,
        },
      ];
    }),
  );
  return leerRecuentosTipo('participante', { respuestas: publicadas, preguntas }, false);
}

export function leerAbiertaSqlite(sql: SqlAccesoPublico) {
  return { control: leerControl(sql), abierta: cuestionarioVigente(sql) ? recuentos(sql) : null };
}

export function cambiarAbiertaSqlite(sql: SqlAccesoPublico, cambio: CambioAbierta) {
  const { habilitada, revision } = leerControl(sql);
  if (cambio.revisionEsperada !== revision) {
    return { estado: 'conflicto' as const, ...leerAbiertaSqlite(sql) };
  }
  if (cambio.accion === 'reiniciar' && existe(sql, 'encuesta_abierta_estado')) {
    sql.ejecutar('DELETE FROM encuesta_abierta_recuentos');
    sembrarRecuentos(sql);
    sql.ejecutar(
      'UPDATE encuesta_abierta_estado SET cuestionario=?, pendientes=0, publicadas=0 WHERE id=1',
      CUESTIONARIO,
    );
  }
  const nueva = cambio.accion === 'reiniciar' ? habilitada : cambio.accion === 'reanudar';
  sql.ejecutar(`CREATE TABLE IF NOT EXISTS encuesta_abierta_control (
    id INTEGER PRIMARY KEY CHECK(id=1), habilitada INTEGER NOT NULL CHECK(habilitada IN (0,1)),
    revision INTEGER NOT NULL CHECK(revision>=0)
  ) STRICT`);
  sql.ejecutar('INSERT OR REPLACE INTO encuesta_abierta_control VALUES (1,?,?)', Number(nueva), revision + 1);
  return { estado: 'activa' as const, ...leerAbiertaSqlite(sql) };
}
