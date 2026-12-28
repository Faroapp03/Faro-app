import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
export const MOTIVO_TABLA = 'La tabla privada no forma parte del repositorio público';

export function omitirTablaCambra(raiz: string = RAIZ): boolean {
  if (process.env.FARO_TABLA_REQUERIDA === 'si') {
    return false;
  }
  for (const relativa of ['datos/cambra.json', 'var/actualizacion/validados/cambra/cambra.json']) {
    try {
      lstatSync(join(raiz, relativa));
      return false;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
  return true;
}
