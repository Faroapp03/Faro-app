import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export class SalidaNoEscribible extends Error {
  override name = 'SalidaNoEscribible';
}

export function prepararSalida(carpeta: string): string {
  const prueba = join(carpeta, `.escritura-${process.pid}`);
  try {
    mkdirSync(carpeta, { recursive: true });
    writeFileSync(prueba, '');
    rmSync(prueba);
  } catch (error) {
    throw new SalidaNoEscribible(
      `FARO_SALIDA no se puede usar para las mediciones: ${carpeta} (${(error as Error).message})`,
      { cause: error },
    );
  }
  return carpeta;
}
