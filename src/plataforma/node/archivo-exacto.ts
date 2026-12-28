import { realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface CarpetaExacta {
  readonly carpeta: string;
  readonly carpetaReal: string;
}

const CODIGOS_DE_NO_ESTA: ReadonlySet<string> = new Set(['ENOENT', 'ENOTDIR', 'ELOOP', 'ENAMETOOLONG']);

export function esArchivoExacto(web: CarpetaExacta, relativa: string): boolean {
  if (relativa.includes('\0')) {
    return false;
  }
  try {
    const real = realpathSync.native(join(web.carpeta, relativa));
    return real === join(web.carpetaReal, relativa) && statSync(real).isFile();
  } catch (error) {
    if (error instanceof Error && 'code' in error && CODIGOS_DE_NO_ESTA.has(String(error.code))) {
      return false;
    }
    throw error;
  }
}
