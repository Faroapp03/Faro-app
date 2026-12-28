import { isDeepStrictEqual } from 'node:util';
import { ARCHIVOS_DEL_PRIMER_ANALISIS } from '../../src/plataforma/archivos-del-paquete.ts';
import { ARCHIVOS_DEL_PRIMER_ANALISIS as DEL_SERVICE_WORKER } from '../../src/service-worker/primer-analisis.js';

export function comprobarPrimerAnalisis(delServiceWorker: readonly string[] = DEL_SERVICE_WORKER): string[] {
  return isDeepStrictEqual([...delServiceWorker], [...ARCHIVOS_DEL_PRIMER_ANALISIS])
    ? []
    : [
        `src/service-worker/primer-analisis.js: ARCHIVOS_DEL_PRIMER_ANALISIS no es la de src/plataforma/archivos-del-paquete.ts (${JSON.stringify(ARCHIVOS_DEL_PRIMER_ANALISIS)})`,
      ];
}
