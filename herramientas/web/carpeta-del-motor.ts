import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const CARPETA_DEL_MOTOR = 'motor';

export function listarArchivos(carpeta: string, base: string = carpeta): string[] {
  return readdirSync(carpeta, { recursive: true, withFileTypes: true })
    .filter((entrada) => entrada.isFile())
    .map((entrada) => relative(base, join(entrada.parentPath, entrada.name)).split(sep).join('/'))
    .sort();
}
