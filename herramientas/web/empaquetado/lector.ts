import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { type ImportDeclaration, parse } from 'acorn';
import { transformSync } from 'esbuild';
import { RUTAS } from '../../../src/plataforma/node/rutas.ts';
import { FUENTE_DEL_LECTOR, LECTOR_PUBLICADO, PUBLICACIONES_CATALOGO } from '../catalogo-cursos.ts';

export const LECTOR_EN_LA_WEB = LECTOR_PUBLICADO.slice('web/'.length);
export const PUBLICACIONES_DEL_LECTOR: readonly string[] = Object.values(PUBLICACIONES_CATALOGO).map((ruta) =>
  ruta.slice('web/'.length),
);
export const FUENTE = join(RUTAS.raiz, FUENTE_DEL_LECTOR);

interface Origen {
  readonly modulo: string;
  readonly nombre: string;
}

function nombreDe(nodo: { type: string; name?: string; value?: unknown }): string {
  return nodo.type === 'Identifier' ? (nodo.name ?? '') : String(nodo.value);
}

function sentencias(codigo: string) {
  return parse(codigo, { ecmaVersion: 'latest', sourceType: 'module' }).body;
}

function importadosDelBarril(codigo: string): Map<string, Origen> {
  const importados = new Map<string, Origen>();
  for (const sentencia of sentencias(codigo)) {
    if (sentencia.type !== 'ImportDeclaration') {
      continue;
    }
    const modulo = join(dirname(FUENTE), String(sentencia.source.value));
    for (const especificador of sentencia.specifiers) {
      if (especificador.type === 'ImportSpecifier') {
        importados.set(especificador.local.name, { modulo, nombre: nombreDe(especificador.imported) });
      }
    }
  }
  return importados;
}

export function origenesDelLector(): ReadonlyMap<string, Origen> {
  const { code } = transformSync(readFileSync(FUENTE, 'utf8'), { loader: 'ts', format: 'esm' });
  const importados = importadosDelBarril(code);
  const exportados = sentencias(code).flatMap((sentencia) =>
    sentencia.type === 'ExportNamedDeclaration' && !sentencia.source ? sentencia.specifiers : [],
  );
  return new Map(
    exportados.flatMap(({ local, exported }) => {
      const origen = importados.get(nombreDe(local));
      return origen ? [[nombreDe(exported), origen] as const] : [];
    }),
  );
}

function directas(sentencia: ImportDeclaration, origenes: ReadonlyMap<string, Origen>, archivo: string): string {
  const porModulo = new Map<string, string[]>();
  for (const especificador of sentencia.specifiers) {
    const origen =
      especificador.type === 'ImportSpecifier' ? origenes.get(nombreDe(especificador.imported)) : undefined;
    if (!origen) {
      throw new Error(`${archivo}: el lector se importa solo por sus nombres`);
    }
    const nombres = porModulo.get(origen.modulo) ?? [];
    nombres.push(`${origen.nombre} as ${especificador.local.name}`);
    porModulo.set(origen.modulo, nombres);
  }
  return [...porModulo]
    .map(([modulo, nombres]) => `import { ${nombres.join(', ')} } from ${JSON.stringify(modulo)};`)
    .join(' ');
}

export function sinBarrilDelLector(archivo: string, codigo: string, origenes: ReadonlyMap<string, Origen>): string {
  if (!codigo.includes(posix.basename(LECTOR_EN_LA_WEB))) {
    return codigo;
  }
  const delLector = sentencias(codigo).filter(
    (sentencia): sentencia is ImportDeclaration =>
      sentencia.type === 'ImportDeclaration' &&
      posix.normalize(posix.join(posix.dirname(archivo), String(sentencia.source.value))) === LECTOR_EN_LA_WEB,
  );
  return delLector.reduceRight(
    (resultado, sentencia) =>
      resultado.slice(0, sentencia.start) + directas(sentencia, origenes, archivo) + resultado.slice(sentencia.end),
    codigo,
  );
}
