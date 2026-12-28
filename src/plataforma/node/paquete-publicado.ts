import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esObjeto } from '../../comun/json.ts';
import { MANIFIESTO } from '../archivos-del-paquete.ts';
import { archivoDelPaquetePublicado, CARPETA_DEL_PAQUETE, versionDelPaquete } from '../paquete-publicado.ts';

const CIFRAS_DE_UNA_SHA256 = 64;
const SHA256_HEXADECIMAL = new RegExp(`^[0-9a-f]{${CIFRAS_DE_UNA_SHA256}}$`);

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export interface PaquetePublicado {
  readonly version: string;
  readonly archivos: readonly string[];
}

export function paqueteDeManifiesto(carpeta: string, bytes: Uint8Array): PaquetePublicado {
  const manifiesto: unknown = JSON.parse(UTF8.decode(bytes));
  if (!esObjeto(manifiesto)) {
    throw new Error(`${MANIFIESTO} de ${carpeta} no es un objeto: vuelve a exportar el paquete`);
  }
  const version = versionDelPaquete(createHash('sha256').update(bytes).digest('hex'));
  const archivos = Object.keys(manifiesto).sort();
  for (const archivo of archivos) {
    const publicado = archivoDelPaquetePublicado(`/${CARPETA_DEL_PAQUETE}/${version}/${archivo}`);
    const entrada = manifiesto[archivo];
    if (
      publicado?.archivo !== archivo ||
      !esObjeto(entrada) ||
      typeof entrada.sha256 !== 'string' ||
      entrada.sha256.length !== CIFRAS_DE_UNA_SHA256 ||
      !SHA256_HEXADECIMAL.test(entrada.sha256)
    ) {
      throw new Error(
        `${MANIFIESTO} de ${carpeta} nombra «${archivo}», que no se puede publicar: vuelve a exportar el paquete`,
      );
    }
  }
  return { version, archivos: [MANIFIESTO, ...archivos] };
}

export function paqueteParaPublicar(carpeta: string): PaquetePublicado {
  return paqueteDeManifiesto(carpeta, readFileSync(join(carpeta, MANIFIESTO)));
}
