import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join, posix, relative, sep } from 'node:path';
import { parse } from 'acorn';

const IMPORTACIONES = new Set([
  'ImportDeclaration',
  'ExportNamedDeclaration',
  'ExportAllDeclaration',
  'ImportExpression',
]);

function importacionesRelativas(codigo: string): string[] {
  const encontradas: string[] = [];
  const nodos: unknown[] = [parse(codigo, { ecmaVersion: 'latest', sourceType: 'module' })];
  for (let nodo = nodos.pop(); nodo !== undefined; nodo = nodos.pop()) {
    if (nodo === null || typeof nodo !== 'object') {
      continue;
    }
    const pieza = nodo as { type?: unknown; source?: { type?: unknown; value?: unknown } };
    const valor = pieza.source?.type === 'Literal' ? pieza.source.value : undefined;
    if (IMPORTACIONES.has(String(pieza.type)) && typeof valor === 'string' && valor.startsWith('.')) {
      encontradas.push(valor);
    }
    nodos.push(...Object.values(nodo).flatMap((valor) => (Array.isArray(valor) ? valor : [valor])));
  }
  return encontradas;
}

export function fuentesQueImporta(
  raiz: string,
  entradas: readonly string[],
  sinRecorrer: ReadonlySet<string> = new Set(),
): string[] {
  const vistas = new Set<string>();
  const pendientes = [...entradas];
  for (let ruta = pendientes.pop(); ruta !== undefined; ruta = pendientes.pop()) {
    if (vistas.has(ruta) || sinRecorrer.has(ruta)) {
      continue;
    }
    const archivo = join(raiz, ruta);
    assert.ok(existsSync(archivo), `Falta el módulo ${ruta}`);
    vistas.add(ruta);
    const fuente = readFileSync(archivo, 'utf8');
    const codigo = ruta.endsWith('.ts') ? stripTypeScriptTypes(fuente) : fuente;
    for (const importada of importacionesRelativas(codigo)) {
      const destino = posix.normalize(posix.join(posix.dirname(ruta), importada.split(/[?#]/)[0] ?? ''));
      pendientes.push(relative(raiz, join(raiz, destino)).split(sep).join('/'));
    }
  }
  return [...vistas].sort();
}
