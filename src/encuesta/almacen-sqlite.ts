import type { AccesoSesionPanel, SesionPanelActiva, SesionPanelInactiva } from '../administracion/sesion.ts';
import { AlmacenSesionRecorridoSqlite } from '../plataforma/acceso-publico/sesion-recorrido-sqlite.ts';
import { AlmacenSesionPanelSqlite } from '../plataforma/acceso-publico/sesion-sqlite.ts';
import type { SqlAccesoPublico } from '../plataforma/acceso-publico/sqlite.ts';
import {
  abiertaDisponibleSqlite,
  cambiarAbiertaSqlite,
  leerAbiertaSqlite,
  responderAbiertaSqlite,
} from './abierta-sqlite.ts';
import {
  type AlmacenEncuesta,
  type Celda,
  entero,
  type LoteEncuesta,
  leerCeldas,
  leerNombreLote,
  leerRespuestaRecibida,
  leerResultadosEncuesta,
  leerTipo,
  MAX_LOTES,
  type RecuentoPregunta,
  type RecuentosTipo,
  type RespuestaRecibida,
  type ResultadoAbrirRonda,
  type ResultadoCrearLote,
  type ResultadoEncuestaSesion,
  type ResultadosEncuesta,
  type RondaEncuesta,
} from './contrato.ts';
import { type CambioAbierta, leerCambioAbierta } from './contrato-abierta.ts';
import { emitidosDe, type LoteNuevo, leerLoteNuevo } from './contrato-lotes.ts';
import { CUESTIONARIO, condicionDe, PREGUNTAS, resumenDe, TIPOS_DE_CODIGO, type TipoDeCodigo } from './cuestionario.ts';
import { CuestionarioConRespuestas, exigir, prepararEncuestaSqlite } from './esquema-sqlite.ts';
import { abrirRondaSqlite, cerrarRondaSqlite, rondaAbierta, rondas } from './rondas-sqlite.ts';

function lotes(sql: SqlAccesoPublico, ronda: number): LoteEncuesta[] {
  const filas = sql.filas(
    'SELECT id,numero,tipo,nombre,emitidos,consumidos FROM encuesta_lotes WHERE ronda=? ORDER BY numero',
    ronda,
  );
  exigir(filas.length <= MAX_LOTES);
  return filas.map((fila) => {
    exigir(typeof fila.id === 'string' && entero(fila.numero) && entero(fila.emitidos) && entero(fila.consumidos));
    exigir(fila.consumidos <= fila.emitidos);
    return {
      id: fila.id,
      numero: fila.numero,
      tipo: leerTipo(fila.tipo),
      nombre: leerNombreLote(fila.nombre),
      emitidos: fila.emitidos,
      consumidos: fila.consumidos,
      sinUsar: fila.emitidos - fila.consumidos,
    };
  });
}
interface Grupo {
  readonly ronda: number;
  readonly tipo: TipoDeCodigo;
}
function recuentoDe(
  sql: SqlAccesoPublico,
  { ronda, tipo }: Grupo,
  pregunta: string,
  admitidos: readonly string[],
): RecuentoPregunta {
  const valores: Record<string, number> = {};
  let denominador = 0;
  for (const valor of admitidos) {
    const filas = sql.filas(
      'SELECT recuento FROM encuesta_recuentos WHERE ronda=? AND tipo=? AND pregunta=? AND valor=?',
      ronda,
      tipo,
      pregunta,
      valor,
    );
    const recuento = filas[0]?.recuento;
    exigir(filas.length === 1 && entero(recuento));
    valores[valor] = recuento;
    denominador += recuento;
  }
  return { denominador, valores, ...resumenDe(tipo, pregunta, valores) };
}
function recuentosDe(sql: SqlAccesoPublico, ronda: number, tipo: TipoDeCodigo, respuestas: number): RecuentosTipo {
  const preguntas: Record<string, RecuentoPregunta> = {};
  for (const [pregunta, admitidos] of Object.entries(PREGUNTAS[tipo])) {
    preguntas[pregunta] = recuentoDe(sql, { ronda, tipo }, pregunta, admitidos);
  }
  for (const [pregunta, recuento] of Object.entries(preguntas)) {
    const condicion = condicionDe(tipo, pregunta);
    const previa = condicion === null ? undefined : preguntas[condicion.pregunta];
    const esperadas =
      condicion === null
        ? respuestas
        : condicion.valores.reduce((suma, valor) => suma + (previa?.valores[valor] ?? Number.NaN), 0);
    exigir(recuento.denominador === esperadas);
  }
  return { respuestas, preguntas };
}
export function leerResultadosSqlite(sql: SqlAccesoPublico, numero: number | null = null): ResultadosEncuesta {
  const todas = rondas(sql);
  const ronda: RondaEncuesta | undefined = numero === null ? todas.at(-1) : todas.find((r) => r.numero === numero);
  exigir(ronda !== undefined);
  const estaAbierta = ronda.abierta;
  const todos = lotes(sql, ronda.numero);
  const totales = Object.fromEntries(
    TIPOS_DE_CODIGO.map((tipo) => {
      const suyos = todos.filter((l) => l.tipo === tipo);
      const emitidos = suyos.reduce((s, l) => s + l.emitidos, 0);
      const consumidos = suyos.reduce((s, l) => s + l.consumidos, 0);
      return [tipo, { emitidos, consumidos, sinUsar: emitidos - consumidos }];
    }),
  ) as ResultadosEncuesta['totales'];
  const recuentos = estaAbierta
    ? null
    : {
        participante: recuentosDe(sql, ronda.numero, 'participante', totales.participante.consumidos),
        profesional: recuentosDe(sql, ronda.numero, 'profesional', totales.profesional.consumidos),
      };
  return leerResultadosEncuesta({
    version: 3,
    ronda,
    rondas: todas,
    cuestionario: CUESTIONARIO,
    abierta: estaAbierta,
    lotes: todos,
    totales,
    recuentos,
  });
}
export function crearLoteSqlite(
  sql: SqlAccesoPublico,
  lote: LoteNuevo,
): { estado: 'creado'; lote: LoteEncuesta } | { estado: 'encuesta_cerrada' | 'lleno' } {
  prepararEncuestaSqlite(sql);
  const ronda = rondaAbierta(sql);
  if (ronda === null) {
    return { estado: 'encuesta_cerrada' };
  }
  const enLaRonda = sql.filas('SELECT count(*) AS n FROM encuesta_lotes WHERE ronda=?', ronda)[0]?.n;
  const ultimo = sql.filas('SELECT coalesce(max(numero),0) AS n FROM encuesta_lotes')[0]?.n;
  exigir(entero(enLaRonda) && entero(ultimo));
  if (enLaRonda >= MAX_LOTES) {
    return { estado: 'lleno' };
  }
  const numero = ultimo + 1;
  sql.ejecutar(
    'INSERT INTO encuesta_lotes (id,numero,ronda,tipo,emitidos,consumidos,nombre,compartido) VALUES(?,?,?,?,?,0,?,?)',
    lote.id,
    numero,
    ronda,
    lote.tipo,
    emitidosDe(lote),
    lote.nombre,
    lote.respuestasMaximas === undefined ? 0 : 1,
  );
  for (const huella of lote.huellas) {
    sql.ejecutar('INSERT INTO encuesta_codigos VALUES(?,?,?)', huella, lote.id, lote.tipo);
  }
  const creado = lotes(sql, ronda).find((l) => l.id === lote.id);
  exigir(creado !== undefined);
  return { estado: 'creado', lote: creado };
}
export function responderSqlite(sql: SqlAccesoPublico, respuesta: RespuestaRecibida): boolean {
  prepararEncuestaSqlite(sql);
  const ronda = rondaAbierta(sql);
  if (ronda === null) {
    return false;
  }
  const filas = sql.filas('SELECT lote,tipo FROM encuesta_codigos WHERE huella=?', respuesta.huella);
  const fila = filas[0];
  if (fila === undefined || fila.tipo !== respuesta.tipo) {
    return false;
  }
  exigir(typeof fila.lote === 'string');
  const lote = sql.filas('SELECT ronda,consumidos,emitidos,compartido FROM encuesta_lotes WHERE id=?', fila.lote)[0];
  exigir(lote !== undefined && entero(lote.consumidos) && entero(lote.emitidos) && lote.consumidos < lote.emitidos);
  exigir(lote.compartido === 0 || lote.compartido === 1);
  exigir(lote.ronda === ronda);
  if (lote.compartido === 0 || lote.consumidos + 1 === lote.emitidos) {
    sql.ejecutar('DELETE FROM encuesta_codigos WHERE huella=?', respuesta.huella);
  }
  sql.ejecutar('UPDATE encuesta_lotes SET consumidos=consumidos+1 WHERE id=?', fila.lote);
  for (const celda of respuesta.celdas) {
    const existe = sql.filas(
      'SELECT 1 FROM encuesta_recuentos WHERE ronda=? AND tipo=? AND pregunta=? AND valor=?',
      ronda,
      respuesta.tipo,
      celda.pregunta,
      celda.valor,
    );
    exigir(existe.length === 1);
    sql.ejecutar(
      'UPDATE encuesta_recuentos SET recuento=recuento+1 WHERE ronda=? AND tipo=? AND pregunta=? AND valor=?',
      ronda,
      respuesta.tipo,
      celda.pregunta,
      celda.valor,
    );
  }
  return true;
}
export function cerrarEncuestaSqlite(sql: SqlAccesoPublico, dia: string): ResultadosEncuesta {
  prepararEncuestaSqlite(sql);
  return leerResultadosSqlite(sql, cerrarRondaSqlite(sql, dia));
}
export function abrirRondaEncuestaSqlite(
  sql: SqlAccesoPublico,
  nombre: string,
  dia: string,
): { estado: 'activa'; encuesta: ResultadosEncuesta } | { estado: 'ronda_abierta' | 'lleno' } {
  prepararEncuestaSqlite(sql);
  const abierta = abrirRondaSqlite(sql, nombre, dia);
  return abierta.estado === 'abierta'
    ? { estado: 'activa', encuesta: leerResultadosSqlite(sql, abierta.numero) }
    : { estado: abierta.estado };
}

type EnSesion = <T>(acceso: AccesoSesionPanel, accion: (sesion: SesionPanelActiva) => T) => T | SesionPanelInactiva;

function conCuestionarioVigente<T>(
  sesion: SesionPanelActiva,
  operacion: () => T,
): T | { estado: 'cuestionario_anterior'; sesion: SesionPanelActiva } {
  try {
    return operacion();
  } catch (error) {
    if (error instanceof CuestionarioConRespuestas) {
      return { estado: 'cuestionario_anterior', sesion };
    }
    throw error;
  }
}
function operacionesDeEncuesta(sql: SqlAccesoPublico, enSesion: EnSesion): AlmacenEncuesta {
  return {
    leerAbiertaDeSesion: async (acceso) =>
      enSesion(acceso, (sesion) => ({ estado: 'activa', sesion, ...leerAbiertaSqlite(sql) })),
    cambiarAbiertaDeSesion: async (acceso, cambio) =>
      enSesion(acceso, (sesion) => ({ ...cambiarAbiertaSqlite(sql, leerCambioAbierta(cambio)), sesion })),
    abiertaDisponible: async () => sql.transaccion(() => abiertaDisponibleSqlite(sql)),
    responderAbierta: async (entrada) => {
      const celdas = leerCeldas('participante', entrada);
      return sql.transaccion(() => responderAbiertaSqlite(sql, celdas));
    },
    crearLoteDeSesion: async (acceso, entrada) => {
      const lote = leerLoteNuevo(entrada);
      return enSesion(acceso, (sesion) =>
        conCuestionarioVigente(sesion, () => ({ ...crearLoteSqlite(sql, lote), sesion })),
      );
    },
    abrirRondaDeSesion: async (acceso, nombre, dia) =>
      enSesion(acceso, (sesion) =>
        conCuestionarioVigente(sesion, () => ({ ...abrirRondaEncuestaSqlite(sql, nombre, dia), sesion })),
      ),
    cerrarEncuestaDeSesion: async (acceso, dia) =>
      enSesion(acceso, (sesion) =>
        conCuestionarioVigente(sesion, () => ({
          estado: 'activa' as const,
          sesion,
          encuesta: cerrarEncuestaSqlite(sql, dia),
        })),
      ),
    leerResultadosDeSesion: async (acceso, ronda) =>
      enSesion(acceso, (sesion) =>
        conCuestionarioVigente(sesion, () => {
          prepararEncuestaSqlite(sql);
          return { estado: 'activa' as const, sesion, encuesta: leerResultadosSqlite(sql, ronda) };
        }),
      ),
    responder: async (entrada) => {
      const respuesta = leerRespuestaRecibida(entrada);
      return sql.transaccion(() => responderSqlite(sql, respuesta));
    },
  };
}

export class AlmacenSesionEncuestaSqlite extends AlmacenSesionRecorridoSqlite implements AlmacenEncuesta {
  private readonly encuesta = operacionesDeEncuesta(this.sql, (acceso, accion) => this.conSesion(acceso, accion));
  cambiarAbiertaDeSesion(acceso: AccesoSesionPanel, cambio: CambioAbierta) {
    return this.encuesta.cambiarAbiertaDeSesion(acceso, cambio);
  }
  abiertaDisponible() {
    return this.encuesta.abiertaDisponible();
  }
  leerAbiertaDeSesion(acceso: AccesoSesionPanel) {
    return this.encuesta.leerAbiertaDeSesion(acceso);
  }
  responderAbierta(celdas: readonly Celda[]) {
    return this.encuesta.responderAbierta(celdas);
  }
  crearLoteDeSesion(acceso: AccesoSesionPanel, lote: LoteNuevo): Promise<ResultadoCrearLote> {
    return this.encuesta.crearLoteDeSesion(acceso, lote);
  }
  abrirRondaDeSesion(acceso: AccesoSesionPanel, nombre: string, dia: string): Promise<ResultadoAbrirRonda> {
    return this.encuesta.abrirRondaDeSesion(acceso, nombre, dia);
  }
  cerrarEncuestaDeSesion(acceso: AccesoSesionPanel, dia: string): Promise<ResultadoEncuestaSesion> {
    return this.encuesta.cerrarEncuestaDeSesion(acceso, dia);
  }
  leerResultadosDeSesion(acceso: AccesoSesionPanel, ronda: number | null): Promise<ResultadoEncuestaSesion> {
    return this.encuesta.leerResultadosDeSesion(acceso, ronda);
  }
  responder(respuesta: RespuestaRecibida): Promise<boolean> {
    return this.encuesta.responder(respuesta);
  }
}

export class AlmacenSesionEncuestaPanelSqlite extends AlmacenSesionPanelSqlite implements AlmacenEncuesta {
  private readonly encuesta = operacionesDeEncuesta(this.sql, (acceso, accion) => this.conSesion(acceso, accion));
  cambiarAbiertaDeSesion(acceso: AccesoSesionPanel, cambio: CambioAbierta) {
    return this.encuesta.cambiarAbiertaDeSesion(acceso, cambio);
  }
  abiertaDisponible() {
    return this.encuesta.abiertaDisponible();
  }
  leerAbiertaDeSesion(acceso: AccesoSesionPanel) {
    return this.encuesta.leerAbiertaDeSesion(acceso);
  }
  responderAbierta(celdas: readonly Celda[]) {
    return this.encuesta.responderAbierta(celdas);
  }
  crearLoteDeSesion(acceso: AccesoSesionPanel, lote: LoteNuevo): Promise<ResultadoCrearLote> {
    return this.encuesta.crearLoteDeSesion(acceso, lote);
  }
  abrirRondaDeSesion(acceso: AccesoSesionPanel, nombre: string, dia: string): Promise<ResultadoAbrirRonda> {
    return this.encuesta.abrirRondaDeSesion(acceso, nombre, dia);
  }
  cerrarEncuestaDeSesion(acceso: AccesoSesionPanel, dia: string): Promise<ResultadoEncuestaSesion> {
    return this.encuesta.cerrarEncuestaDeSesion(acceso, dia);
  }
  leerResultadosDeSesion(acceso: AccesoSesionPanel, ronda: number | null): Promise<ResultadoEncuestaSesion> {
    return this.encuesta.leerResultadosDeSesion(acceso, ronda);
  }
  responder(respuesta: RespuestaRecibida): Promise<boolean> {
    return this.encuesta.responder(respuesta);
  }
}
