import {
  DESTINO_INICIAL,
  type DestinoAvisos,
  esRevisionDestino,
  leerDestinoAvisos,
  type ResumenDestinoAvisos,
  resumenDe,
} from '../../administracion/avisos-destino.ts';
import { leerDestinoCorreo } from '../../administracion/destino-correo.ts';
import type { SqlAccesoPublico } from './sqlite.ts';

const TABLA = 'administracion_avisos_destino';
export interface CambioDestinoSqlite {
  readonly estado: 'cambiado' | 'conflicto';
  readonly destino: ResumenDestinoAvisos;
}

function existeTabla(sql: SqlAccesoPublico): boolean {
  return sql.filas(`SELECT name FROM sqlite_master WHERE type='table' AND name='${TABLA}'`).length === 1;
}
function crearTabla(sql: SqlAccesoPublico): void {
  sql.ejecutar(`CREATE TABLE ${TABLA} (
    id INTEGER PRIMARY KEY CHECK(id=1),
    version INTEGER NOT NULL CHECK(version=1),
    correo TEXT CHECK(correo IS NULL OR length(correo) BETWEEN 1 AND 254),
    revision INTEGER NOT NULL CHECK(revision>=0),
    cambiado_en INTEGER CHECK(cambiado_en IS NULL OR cambiado_en>=0),
    verificacion TEXT NOT NULL CHECK(verificacion IN ('sin_destino','pendiente','verificado')),
    CHECK((correo IS NULL)=(verificacion='sin_destino'))) STRICT`);
  sql.ejecutar(`INSERT INTO ${TABLA} VALUES (1,1,NULL,0,NULL,'sin_destino')`);
}

export function leerDestinoSqlite(sql: SqlAccesoPublico): DestinoAvisos {
  if (!existeTabla(sql)) {
    return DESTINO_INICIAL;
  }
  const filas = sql.filas(`SELECT id,version,correo,revision,cambiado_en,verificacion FROM ${TABLA}`);
  const fila = filas[0];
  if (filas.length !== 1 || fila?.id !== 1) {
    throw new Error('Destino de avisos no válido');
  }
  return leerDestinoAvisos({
    version: fila.version,
    correo: fila.correo,
    revision: fila.revision,
    cambiadoEn: fila.cambiado_en,
    verificacion: fila.verificacion,
  });
}

export function cambiarDestinoSqlite(
  sql: SqlAccesoPublico,
  revisionEsperada: number,
  entrada: string | null,
  ahora: number,
): CambioDestinoSqlite {
  if (!esRevisionDestino(revisionEsperada) || !esRevisionDestino(ahora)) {
    throw new Error('Cambio del destino de avisos no válido');
  }
  const correo = entrada === null ? null : leerDestinoCorreo(entrada);
  const anterior = leerDestinoSqlite(sql);
  if (anterior.revision !== revisionEsperada) {
    return { estado: 'conflicto', destino: resumenDe(anterior) };
  }
  if (anterior.revision >= Number.MAX_SAFE_INTEGER) {
    throw new Error('Revisión del destino de avisos agotada');
  }
  if (!existeTabla(sql)) {
    crearTabla(sql);
  }
  const destino = leerDestinoAvisos({
    version: 1,
    correo,
    revision: anterior.revision + 1,
    cambiadoEn: ahora,
    verificacion: correo === null ? 'sin_destino' : 'pendiente',
  });
  sql.ejecutar(
    `UPDATE ${TABLA} SET correo=?,revision=?,cambiado_en=?,verificacion=? WHERE id=1`,
    destino.correo,
    destino.revision,
    destino.cambiadoEn,
    destino.verificacion,
  );
  return { estado: 'cambiado', destino: resumenDe(destino) };
}
export function verificarDestinoSqlite(
  sql: SqlAccesoPublico,
  revisionEsperada: number,
  entrada: string,
): CambioDestinoSqlite {
  if (!esRevisionDestino(revisionEsperada)) {
    throw new Error('Verificación del destino de avisos no válida');
  }
  const correo = leerDestinoCorreo(entrada);
  const anterior = leerDestinoSqlite(sql);
  if (anterior.revision !== revisionEsperada || anterior.correo !== correo) {
    return { estado: 'conflicto', destino: resumenDe(anterior) };
  }
  sql.ejecutar(`UPDATE ${TABLA} SET verificacion='verificado' WHERE id=1 AND revision=?`, revisionEsperada);
  return { estado: 'cambiado', destino: resumenDe(leerDestinoSqlite(sql)) };
}
