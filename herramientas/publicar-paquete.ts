import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MANIFIESTO } from '../src/plataforma/archivos-del-paquete.ts';
import { paqueteDeManifiesto } from '../src/plataforma/node/paquete-publicado.ts';
import { CARPETA_DEL_PAQUETE } from '../src/plataforma/paquete-publicado.ts';

function prepararPaquete(carpeta: string): { version: string; archivos: ReadonlyMap<string, Buffer> } {
  const bytesDelManifiesto = readFileSync(join(carpeta, MANIFIESTO));
  const paquete = paqueteDeManifiesto(carpeta, bytesDelManifiesto);
  const manifiesto = JSON.parse(bytesDelManifiesto.toString('utf8')) as Record<string, { sha256: string }>;
  const archivos = new Map<string, Buffer>([[MANIFIESTO, bytesDelManifiesto]]);
  for (const archivo of paquete.archivos.slice(1)) {
    const contenido = archivo === MANIFIESTO ? bytesDelManifiesto : readFileSync(join(carpeta, archivo));
    const entrada = manifiesto[archivo] as { sha256: string };
    if (createHash('sha256').update(contenido).digest('hex') !== entrada.sha256) {
      throw new Error(`${archivo} no coincide con su huella en ${MANIFIESTO}: vuelve a exportar el paquete`);
    }
    archivos.set(archivo, contenido);
  }
  return { version: paquete.version, archivos };
}

export function publicarPaquete(paquete: string, web: string): string {
  const { version, archivos } = prepararPaquete(paquete);
  const publicado = join(web, CARPETA_DEL_PAQUETE);
  const destino = join(publicado, version);
  mkdirSync(destino, { recursive: true });
  for (const [archivo, contenido] of archivos) {
    writeFileSync(join(destino, archivo), contenido);
  }
  for (const vieja of readdirSync(publicado).filter((nombre) => nombre !== version)) {
    rmSync(join(publicado, vieja), { recursive: true, force: true });
  }
  return version;
}
