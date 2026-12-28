import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHIVOS_DE_VECTORES } from '../../motores/ocupaciones/src/index.ts';
import { ARCHIVOS_EXTRA_DEL_PAQUETE, MANIFIESTO } from '../../src/plataforma/archivos-del-paquete.ts';

const DATOS = fileURLToPath(new URL('../../datos/', import.meta.url));
const CARPETA = join(DATOS, 'vectores-movil');
const ARCHIVO = ARCHIVOS_EXTRA_DEL_PAQUETE.vectoresMovil;

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

function contenido(): { bytes: Buffer; origenes: Record<string, string> } {
  const huellas = JSON.parse(readFileSync(join(CARPETA, 'huellas.json'), 'utf8')) as Record<string, string>;
  const archivos: Record<string, string> = {};
  const origenes: Record<string, string> = {};
  for (const archivo of ARCHIVOS_DE_VECTORES) {
    const bytes = readFileSync(join(CARPETA, archivo));
    if (sha256(bytes) !== huellas[archivo]) {
      throw new Error(`${archivo} no coincide con su huella en datos/vectores-movil/huellas.json`);
    }
    archivos[archivo] = bytes.toString('base64');
    origenes[`datos/vectores-movil/${archivo}`] = sha256(bytes);
  }
  const datos = {
    formato: 1,
    fuente:
      'Tabla derivada de EmbeddingGemma 2 (Google DeepMind, Apache-2.0), ajustada y destilada por Faro con datos de ' +
      'ESCO (UE, CC BY 4.0) y de la OIT. Ver datos/vectores-movil/LICENCIA.md.',
    huellas: Object.fromEntries(ARCHIVOS_DE_VECTORES.map((archivo) => [archivo, huellas[archivo]])),
    archivos,
  };
  return { bytes: Buffer.from(`${JSON.stringify(datos)}\n`), origenes };
}

const { bytes, origenes } = contenido();
const manifiesto = JSON.parse(readFileSync(join(DATOS, MANIFIESTO), 'utf8')) as Record<string, unknown>;
const entrada = { origenes, sha256: sha256(bytes) };

if (process.argv.includes('--comprobar')) {
  const guardado = (() => {
    try {
      return readFileSync(join(DATOS, ARCHIVO));
    } catch {
      return null;
    }
  })();
  const igual = guardado?.equals(bytes) && JSON.stringify(manifiesto[ARCHIVO]) === JSON.stringify(entrada);
  console.log(igual ? `${ARCHIVO} y su huella están al día` : `${ARCHIVO} no está al día: ejecuta la herramienta`);
  process.exit(igual ? 0 : 1);
}

writeFileSync(join(DATOS, ARCHIVO), bytes);
manifiesto[ARCHIVO] = entrada;
writeFileSync(join(DATOS, MANIFIESTO), `${JSON.stringify(manifiesto, null, 2)}\n`);
console.log(`Escrito datos/${ARCHIVO} (${bytes.length} bytes) y su huella en datos/${MANIFIESTO}`);
