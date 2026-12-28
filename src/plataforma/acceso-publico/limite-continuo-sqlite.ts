import type { SqlAccesoPublico } from './sqlite.ts';

export interface IdentificadoresLimite {
  readonly clave: string;
  readonly recientes: readonly string[];
  readonly anteriores: readonly string[];
  readonly prefijo?: { readonly clave: string; readonly recientes: readonly string[] };
}
export type DecisionDelLimite = boolean | 'saturado';
export const VERSION_CONTRATO_LIMITE = 3;
const MAX_RECIENTES = 4;
export const VENTANA_MS = 900_000;
export const MAX_INTENTOS = 10;
const MAX_FILAS = 10_000;
const MAX_PREFIJOS = 1000;
const MAX_INTENTOS_PREFIJO = 30;
const RED = { tabla: 'portal_limite_continuo', maximo: MAX_INTENTOS } as const;
const PREFIJO = { tabla: 'portal_limite_prefijos', maximo: MAX_INTENTOS_PREFIJO } as const;
type TablaDeMarcas = typeof RED | typeof PREFIJO;
const HUELLA = /^[a-f0-9]{64}$/;
function intentosVigentes(sql: SqlAccesoPublico, clave: string, ahora: number, de: TablaDeMarcas = RED) {
  const fila = sql.filas(`SELECT marcas FROM ${de.tabla} WHERE clave=?`, clave)[0];
  let marcas: unknown = [];
  if (fila) {
    if (typeof fila.marcas !== 'string') {
      throw new Error('Límite no disponible');
    }
    marcas = JSON.parse(fila.marcas) as unknown;
  }
  if (
    !Array.isArray(marcas) ||
    marcas.length > de.maximo ||
    !marcas.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= ahora)
  ) {
    throw new Error('Límite no disponible');
  }
  return { existe: !!fila, vigentes: (marcas as number[]).filter((n) => n > ahora - VENTANA_MS) };
}
function intentosEnVentana(sql: SqlAccesoPublico, ids: IdentificadoresLimite, ahora: number) {
  const propios = intentosVigentes(sql, ids.clave, ahora);
  let total = propios.vigentes.length + intentosAnteriores(sql, ids.anteriores, ahora);
  let conocida = propios.existe;
  for (const id of ids.recientes) {
    const vecinos = intentosVigentes(sql, id, ahora);
    total += vecinos.vigentes.length;
    conocida ||= vecinos.existe;
  }
  total -= duplicados(sql, ids, ahora);
  return { vigentes: propios.vigentes, total, conocida };
}

function contarEspejo(
  espejo: Record<string, unknown>,
  disponibles: Map<string, Map<number, number>>,
  ahora: number,
): number {
  if (
    typeof espejo.nueva !== 'string' ||
    !HUELLA.test(espejo.nueva) ||
    typeof espejo.marca !== 'number' ||
    !Number.isSafeInteger(espejo.marca) ||
    espejo.marca < 0 ||
    espejo.marca > ahora
  ) {
    throw new Error('Espejo no disponible');
  }
  if (espejo.marca <= ahora - VENTANA_MS) {
    return 0;
  }
  const marcas = disponibles.get(espejo.nueva);
  if (!marcas) {
    return 0;
  }
  const cantidad = marcas.get(espejo.marca) ?? 0;
  if (!cantidad) {
    throw new Error('Espejo no disponible');
  }
  marcas.set(espejo.marca, cantidad - 1);
  return 1;
}
function contarEspejosAntiguos(
  sql: SqlAccesoPublico,
  antigua: string,
  disponibles: Map<string, Map<number, number>>,
  ahora: number,
): number {
  const fila = sql.filas('SELECT usados,caduca FROM administracion_recorrido_intentos WHERE clave=?', antigua)[0];
  if (!fila || typeof fila.caduca !== 'number' || fila.caduca <= ahora) {
    return 0;
  }
  const espejos = sql.filas('SELECT nueva,marca FROM portal_limite_espejos WHERE antigua=?', antigua);
  if (typeof fila.usados !== 'number' || espejos.length > fila.usados) {
    throw new Error('Espejo no disponible');
  }
  return espejos.reduce((total, espejo) => total + contarEspejo(espejo, disponibles, ahora), 0);
}
function duplicados(sql: SqlAccesoPublico, ids: IdentificadoresLimite, ahora: number): number {
  const disponibles = new Map<string, Map<number, number>>();
  for (const clave of [ids.clave, ...ids.recientes]) {
    const marcas = new Map<number, number>();
    for (const marca of intentosVigentes(sql, clave, ahora).vigentes) {
      marcas.set(marca, (marcas.get(marca) ?? 0) + 1);
    }
    disponibles.set(clave, marcas);
  }
  return ids.anteriores.reduce((total, antigua) => total + contarEspejosAntiguos(sql, antigua, disponibles, ahora), 0);
}
function intentosAnteriores(sql: SqlAccesoPublico, ids: readonly string[], ahora: number): number {
  let total = 0;
  for (const id of ids) {
    const fila = sql.filas('SELECT usados,caduca FROM administracion_recorrido_intentos WHERE clave=?', id)[0];
    if (!fila) {
      continue;
    }
    if (
      typeof fila.usados !== 'number' ||
      !Number.isSafeInteger(fila.usados) ||
      fila.usados < 0 ||
      fila.usados > MAX_INTENTOS ||
      typeof fila.caduca !== 'number' ||
      !Number.isSafeInteger(fila.caduca)
    ) {
      throw new Error('Límite antiguo no disponible');
    }
    if (fila.caduca > ahora) {
      total += fila.usados;
    }
  }
  return total;
}

function retirarVencidos(sql: SqlAccesoPublico, ahora: number): void {
  sql.ejecutar(
    'DELETE FROM portal_limite_espejos WHERE marca<=? OR antigua IN (SELECT clave FROM administracion_recorrido_intentos WHERE caduca<=?)',
    ahora - VENTANA_MS,
    ahora,
  );
  sql.ejecutar('DELETE FROM portal_limite_continuo WHERE caduca<=?', ahora);
  sql.ejecutar('DELETE FROM portal_limite_prefijos WHERE caduca<=?', ahora);
  sql.ejecutar('DELETE FROM administracion_recorrido_intentos WHERE caduca<=?', ahora);
}

function cabeOtraClave(
  sql: SqlAccesoPublico,
  tabla: 'portal_limite_continuo' | 'administracion_recorrido_intentos' | 'portal_limite_prefijos',
) {
  const fila = sql.filas(`SELECT count(*) AS total FROM ${tabla}`)[0];
  if (!fila || typeof fila.total !== 'number') {
    throw new Error('Límite no disponible');
  }
  return fila.total < (tabla === 'portal_limite_prefijos' ? MAX_PREFIJOS : MAX_FILAS);
}

function anotar(
  sql: SqlAccesoPublico,
  de: TablaDeMarcas,
  { clave, vigentes }: { clave: string; vigentes: number[] },
  ahora: number,
): void {
  vigentes.push(ahora);
  sql.ejecutar(
    `INSERT INTO ${de.tabla} (clave,marcas,caduca) VALUES (?,?,?) ON CONFLICT(clave) DO UPDATE SET marcas=excluded.marcas,caduca=excluded.caduca`,
    clave,
    JSON.stringify(vigentes),
    ahora + VENTANA_MS,
  );
}

function consumirEnElPrefijo(sql: SqlAccesoPublico, ids: IdentificadoresLimite, ahora: number): DecisionDelLimite {
  if (!ids.prefijo) {
    return 'saturado';
  }
  const propios = intentosVigentes(sql, ids.prefijo.clave, ahora, PREFIJO);
  let total = propios.vigentes.length;
  let conocido = propios.existe;
  for (const id of ids.prefijo.recientes) {
    const vecinos = intentosVigentes(sql, id, ahora, PREFIJO);
    total += vecinos.vigentes.length;
    conocido ||= vecinos.existe;
  }
  if (total >= MAX_INTENTOS_PREFIJO || (!conocido && !cabeOtraClave(sql, 'portal_limite_prefijos'))) {
    return 'saturado';
  }
  anotar(sql, PREFIJO, { clave: ids.prefijo.clave, vigentes: propios.vigentes }, ahora);
  return true;
}

function huellas(valor: unknown, maximo: number): valor is readonly string[] {
  return (
    Array.isArray(valor) &&
    valor.length <= maximo &&
    valor.every((v) => typeof v === 'string' && HUELLA.test(v)) &&
    new Set(valor).size === valor.length
  );
}
function prefijoValido({ prefijo }: IdentificadoresLimite): boolean {
  return (
    prefijo === undefined ||
    (typeof prefijo === 'object' &&
      prefijo !== null &&
      HUELLA.test(prefijo.clave) &&
      huellas(prefijo.recientes, MAX_RECIENTES) &&
      !prefijo.recientes.includes(prefijo.clave))
  );
}
function exigirIdentificadores(ids: IdentificadoresLimite, ahora: number): void {
  if (
    !ids ||
    !HUELLA.test(ids.clave) ||
    !huellas(ids.recientes, MAX_RECIENTES) ||
    ids.recientes.includes(ids.clave) ||
    !huellas(ids.anteriores, 2) ||
    !prefijoValido(ids) ||
    !Number.isSafeInteger(ahora) ||
    ahora < 0 ||
    ahora > Number.MAX_SAFE_INTEGER - VENTANA_MS
  ) {
    throw new Error('Límite no válido');
  }
}

function prepararEsquemaEspejos(sql: SqlAccesoPublico, estado: Record<string, unknown>): void {
  const espejos = sql.filas("SELECT name FROM sqlite_master WHERE type='table' AND name='portal_limite_espejos'");
  if (Object.hasOwn(estado, 'limite_espejos_version')) {
    if (estado.limite_espejos_version !== 1 || espejos.length !== 1) {
      throw new Error('Esquema de espejos incompleto');
    }
  } else {
    if (espejos.length) {
      throw new Error('Esquema de espejos incompleto');
    }
    sql.ejecutar(
      'ALTER TABLE publico_estado ADD COLUMN limite_espejos_version INTEGER NOT NULL DEFAULT 0 CHECK(limite_espejos_version IN (0,1))',
    );
    sql.ejecutar(
      'CREATE TABLE portal_limite_espejos (antigua TEXT NOT NULL, nueva TEXT NOT NULL, marca INTEGER NOT NULL) STRICT',
    );
    sql.ejecutar('CREATE INDEX portal_limite_espejos_antigua ON portal_limite_espejos(antigua)');
    sql.ejecutar('CREATE INDEX portal_limite_espejos_marca ON portal_limite_espejos(marca)');
    sql.ejecutar('UPDATE publico_estado SET limite_espejos_version=1 WHERE id=1');
  }
}

function prepararEsquemaPrefijos(sql: SqlAccesoPublico, estado: Record<string, unknown>): void {
  const prefijos = sql.filas("SELECT name FROM sqlite_master WHERE type='table' AND name='portal_limite_prefijos'");
  if (Object.hasOwn(estado, 'limite_prefijos_version')) {
    if (estado.limite_prefijos_version !== 1 || prefijos.length !== 1) {
      throw new Error('Esquema de prefijos incompleto');
    }
    return;
  }
  if (prefijos.length) {
    throw new Error('Esquema de prefijos incompleto');
  }
  sql.ejecutar(
    'ALTER TABLE publico_estado ADD COLUMN limite_prefijos_version INTEGER NOT NULL DEFAULT 0 CHECK(limite_prefijos_version IN (0,1))',
  );
  sql.ejecutar(
    'CREATE TABLE portal_limite_prefijos (clave TEXT PRIMARY KEY, marcas TEXT NOT NULL, caduca INTEGER NOT NULL) STRICT',
  );
  sql.ejecutar('UPDATE publico_estado SET limite_prefijos_version=1 WHERE id=1');
}

function sumarIntentoAntiguo(sql: SqlAccesoPublico, clave: string, ahora: number): boolean {
  const fila = sql.filas('SELECT usados FROM administracion_recorrido_intentos WHERE clave=?', clave)[0];
  if (fila) {
    if (typeof fila.usados !== 'number' || !Number.isSafeInteger(fila.usados) || fila.usados < 0) {
      throw new Error('Límite no disponible');
    }
    if (fila.usados >= MAX_INTENTOS) {
      return false;
    }
    sql.ejecutar('UPDATE administracion_recorrido_intentos SET usados=usados+1 WHERE clave=?', clave);
  } else {
    if (!cabeOtraClave(sql, 'administracion_recorrido_intentos')) {
      return false;
    }
    sql.ejecutar('INSERT INTO administracion_recorrido_intentos VALUES (?,?,1)', clave, ahora + VENTANA_MS);
  }
  return true;
}

export class AlmacenLimiteContinuoSqlite {
  private readonly sql: SqlAccesoPublico;
  constructor(sql: SqlAccesoPublico) {
    this.sql = sql;
    sql.transaccion(() => {
      const estado = sql.filas('SELECT * FROM publico_estado WHERE id=1')[0];
      const tablas = sql.filas("SELECT name FROM sqlite_master WHERE type='table' AND name='portal_limite_continuo'");
      if (!estado) {
        throw new Error('Autoridad del límite no disponible');
      }
      if (Object.hasOwn(estado, 'limite_continuo_version')) {
        if (estado.limite_continuo_version !== 1 || tablas.length !== 1) {
          throw new Error('Esquema del límite incompleto');
        }
      } else {
        if (tablas.length) {
          throw new Error('Esquema del límite incompleto');
        }
        sql.ejecutar(
          'ALTER TABLE publico_estado ADD COLUMN limite_continuo_version INTEGER NOT NULL DEFAULT 0 CHECK(limite_continuo_version IN (0,1))',
        );
        sql.ejecutar(
          'CREATE TABLE portal_limite_continuo (clave TEXT PRIMARY KEY, marcas TEXT NOT NULL, caduca INTEGER NOT NULL) STRICT',
        );
        sql.ejecutar('UPDATE publico_estado SET limite_continuo_version=1 WHERE id=1');
      }
      prepararEsquemaEspejos(sql, estado);
      prepararEsquemaPrefijos(sql, estado);
    });
  }
  consumir(ids: IdentificadoresLimite, ahora: number): DecisionDelLimite {
    exigirIdentificadores(ids, ahora);
    return this.sql.transaccion(() => {
      retirarVencidos(this.sql, ahora);
      const { vigentes, total, conocida } = intentosEnVentana(this.sql, ids, ahora);
      if (total >= MAX_INTENTOS) {
        return false;
      }
      if (!conocida && !cabeOtraClave(this.sql, 'portal_limite_continuo')) {
        return consumirEnElPrefijo(this.sql, ids, ahora);
      }
      anotar(this.sql, RED, { clave: ids.clave, vigentes }, ahora);
      return true;
    });
  }
  consumirConEspejo(ids: IdentificadoresLimite, ahora: number): DecisionDelLimite {
    exigirIdentificadores(ids, ahora);
    const antigua = ids.anteriores[0];
    if (!antigua) {
      throw new Error('Límite antiguo no disponible');
    }
    return this.sql.transaccion(() => {
      retirarVencidos(this.sql, ahora);
      const { vigentes, total, conocida } = intentosEnVentana(this.sql, ids, ahora);
      const fila = this.sql.filas('SELECT usados FROM administracion_recorrido_intentos WHERE clave=?', antigua)[0];
      if (total >= MAX_INTENTOS) {
        return false;
      }
      if (
        !conocida &&
        ((!fila && !cabeOtraClave(this.sql, 'administracion_recorrido_intentos')) ||
          !cabeOtraClave(this.sql, 'portal_limite_continuo'))
      ) {
        return consumirEnElPrefijo(this.sql, ids, ahora);
      }
      if (!fila) {
        this.sql.ejecutar('INSERT INTO administracion_recorrido_intentos VALUES (?,?,1)', antigua, ahora + VENTANA_MS);
      } else {
        this.sql.ejecutar('UPDATE administracion_recorrido_intentos SET usados=usados+1 WHERE clave=?', antigua);
      }
      anotar(this.sql, RED, { clave: ids.clave, vigentes }, ahora);
      this.sql.ejecutar(
        'INSERT INTO portal_limite_espejos (antigua,nueva,marca) VALUES (?,?,?)',
        antigua,
        ids.clave,
        ahora,
      );
      return true;
    });
  }
  consumirAntiguo(clave: string, ahora: number): boolean {
    if (
      typeof clave !== 'string' ||
      !HUELLA.test(clave) ||
      !Number.isSafeInteger(ahora) ||
      ahora < 0 ||
      ahora > Number.MAX_SAFE_INTEGER - VENTANA_MS
    ) {
      throw new Error('Límite no válido');
    }
    return this.sql.transaccion(() => {
      retirarVencidos(this.sql, ahora);
      return sumarIntentoAntiguo(this.sql, clave, ahora);
    });
  }
  admite(ids: IdentificadoresLimite, ahora: number): boolean {
    exigirIdentificadores(ids, ahora);
    return this.sql.transaccion(() => intentosEnVentana(this.sql, ids, ahora).total < MAX_INTENTOS);
  }
  vencimiento(): number | null {
    const fila = this.sql.filas(
      'SELECT min(caduca) AS caduca FROM (SELECT caduca FROM portal_limite_continuo UNION ALL SELECT caduca FROM administracion_recorrido_intentos UNION ALL SELECT caduca FROM portal_limite_prefijos)',
    )[0];
    if (!fila || (fila.caduca !== null && (typeof fila.caduca !== 'number' || !Number.isSafeInteger(fila.caduca)))) {
      throw new Error('Límite no disponible');
    }
    return fila.caduca;
  }
  retirarVencidos(ahora: number): void {
    if (!Number.isSafeInteger(ahora) || ahora < 0) {
      throw new Error('Límite no válido');
    }
    this.sql.transaccion(() => retirarVencidos(this.sql, ahora));
  }
}
