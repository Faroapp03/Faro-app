import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fuentesQueImporta } from '../ayudas/fuentes-que-importa.ts';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const PLAZO_MS = 10_000;
const ENTRADAS = [
  'herramientas/web/contexto.ts',
  'herramientas/web/referencias.ts',
  'herramientas/web/politica-cache.ts',
  'herramientas/web/publicados.ts',
  'herramientas/web/etiquetas.ts',
  'src/plataforma/cabeceras-web.ts',
];
const DATOS = [
  'biome.json',
  'servicios/videos/medios.json',
  'src/plataforma/politica-cache-web.ts',
  'src/administracion/secciones-web.js',
  'web/scripts/secciones-publicas.js',
];
const REGISTRO = 'src/plataforma/extensiones-instaladas.ts';

function copiar(raiz: string, rutas: readonly string[]): void {
  for (const ruta of rutas) {
    mkdirSync(dirname(join(raiz, ruta)), { recursive: true });
    copyFileSync(join(RAIZ, ruta), join(raiz, ruta));
  }
}

export function webAislada(archivos: Readonly<Record<string, string>>, programa: string): string {
  const raiz = mkdtempSync(join(tmpdir(), 'Mis documentos Año 2026-publicacion-'));
  try {
    copiar(raiz, [...fuentesQueImporta(RAIZ, ENTRADAS, new Set([REGISTRO])), ...DATOS]);
    symlinkSync(join(RAIZ, 'node_modules'), join(raiz, 'node_modules'));
    writeFileSync(join(raiz, 'package.json'), '{"type":"module"}\n');
    mkdirSync(dirname(join(raiz, REGISTRO)), { recursive: true });
    writeFileSync(join(raiz, REGISTRO), '');
    for (const [archivo, contenido] of Object.entries(archivos)) {
      const destino = join(raiz, 'web', archivo);
      mkdirSync(dirname(destino), { recursive: true });
      writeFileSync(destino, contenido);
    }
    const entrada = join(raiz, 'herramientas/web/fixture.ts');
    writeFileSync(entrada, programa);
    return execFileSync(process.execPath, [entrada], { cwd: tmpdir(), encoding: 'utf8', timeout: PLAZO_MS });
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
}
