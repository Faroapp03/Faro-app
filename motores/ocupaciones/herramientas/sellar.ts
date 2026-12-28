import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MOTOR = fileURLToPath(new URL('../', import.meta.url));
export const SELLO = join(MOTOR, 'sello.json');
const CARPETAS = ['src', 'modelos'];

export interface Sello {
  algoritmo: 'sha256';
  archivos: Record<string, string>;
}

function seEjecuta(ruta: string): boolean {
  return !ruta.endsWith('.md');
}

export function selloActual(motor: string = MOTOR): Sello {
  const rutas = CARPETAS.flatMap((carpeta) =>
    readdirSync(join(motor, carpeta), { recursive: true, withFileTypes: true })
      .filter((entrada) => entrada.isFile())
      .map((entrada) => relative(motor, join(entrada.parentPath, entrada.name)).split(sep).join('/')),
  )
    .filter(seEjecuta)
    .sort();
  const archivos: Record<string, string> = {};
  for (const ruta of rutas) {
    archivos[ruta] = createHash('sha256')
      .update(readFileSync(join(motor, ruta)))
      .digest('hex');
  }
  return { algoritmo: 'sha256', archivos };
}

export function textoDelSello(sello: Sello): string {
  return `${JSON.stringify(sello, null, 2)}\n`;
}

if (import.meta.main) {
  const texto = textoDelSello(selloActual());
  if (process.argv.includes('--comprobar')) {
    if (readFileSync(SELLO, 'utf8') !== texto) {
      console.error('El sello del motor de ocupaciones no coincide con sus archivos (motores/ocupaciones/README.md)');
      process.exitCode = 1;
    }
  } else {
    writeFileSync(SELLO, texto);
  }
}
