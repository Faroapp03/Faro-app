import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { parse } from 'acorn';
import type { ContextoWeb } from './contexto.ts';

export function huellaSri(contenido: Uint8Array | string): string {
  return `sha384-${createHash('sha384').update(contenido).digest('base64')}`;
}

export const MOTOR_EN_LAS_PAGINAS: readonly string[] = [
  ...['privacidad.js', 'avisos.js', 'limites.js'].map((modulo) => `motor/src/seguridad/${modulo}`),
  'motor/src/catalogo-cursos/calendarios.js',
  'motor/src/catalogo-cursos/forma.js',
  'motor/src/seleccion-formacion/carga.js',
];

export function huellasDelMotorEnLasPaginas(
  contexto: ContextoWeb,
  entradas: readonly string[] = MOTOR_EN_LAS_PAGINAS,
): Record<string, string> {
  return huellasDelGrafoDelMotor(entradas, (archivo) => {
    const bytes = contexto.motor.get(archivo);
    if (!bytes) {
      throw new Error(`Falta el módulo del motor de referencia: ${archivo}`);
    }
    return bytes;
  });
}

function huellasDelGrafoDelMotor(
  entradas: readonly string[],
  leerModulo: (archivo: string) => Uint8Array,
): Record<string, string> {
  const huellas: Record<string, string> = {};
  const pendientes = [...entradas];
  for (let archivo = pendientes.pop(); archivo; archivo = pendientes.pop()) {
    if (archivo in huellas) {
      continue;
    }
    const contenido = leerModulo(archivo);
    huellas[archivo] = huellaSri(contenido);
    for (const importado of importacionesEstaticas(new TextDecoder().decode(contenido))) {
      pendientes.push(posix.join(posix.dirname(archivo), importado));
    }
  }
  return huellas;
}

function importacionesEstaticas(codigo: string): string[] {
  const programa = parse(codigo, { ecmaVersion: 'latest', sourceType: 'module' });
  return programa.body.flatMap((nodo) => {
    if (
      nodo.type !== 'ImportDeclaration' &&
      nodo.type !== 'ExportNamedDeclaration' &&
      nodo.type !== 'ExportAllDeclaration'
    ) {
      return [];
    }
    const fuente = nodo.source?.value;
    return typeof fuente === 'string' && (fuente.startsWith('./') || fuente.startsWith('../')) && fuente.endsWith('.js')
      ? [fuente]
      : [];
  });
}
