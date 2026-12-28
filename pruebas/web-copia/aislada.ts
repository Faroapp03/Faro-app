import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { servicioConValores, VALORES_NEUTROS } from '../../herramientas/web/servicio/servicio-publicado.ts';
import { fuentesQueImporta } from '../ayudas/fuentes-que-importa.ts';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const P_HTML = '<p>Público</p>';
const PLAZO_MS = 20_000;
const ENTRADAS = [
  'herramientas/web/preparar.ts',
  'herramientas/web/copia-sin-conexion.ts',
  'herramientas/web/version-copia.ts',
  'herramientas/web/publicados.ts',
  'herramientas/web/politica-cache.ts',
  'herramientas/web/comunes.ts',
  'herramientas/web/datos-globales.ts',
];
const MODULOS_DEL_SERVICIO = readdirSync(join(RAIZ, 'src/service-worker'))
  .filter((nombre) => nombre.endsWith('.js'))
  .map((nombre) => `src/service-worker/${nombre}`);
const DATOS = [
  ...MODULOS_DEL_SERVICIO,
  'biome.json',
  'plataforma_datos/ia_y_trabajo/fuentes/hechos_informe/registro.json',
  'plataforma_datos/ia_y_trabajo/fuentes/hechos_informe/fuente.json',
  'compartido/contacto-publico.js',
  'src/plataforma/politica-cache-web.ts',
  'src/administracion/secciones-web.js',
  'web/scripts/secciones-publicas.js',
];
const ENLAZADOS = ['node_modules', 'src/datos-globales/datos.ts', 'src/plataforma/node/paquete-publicado.ts'];
const CONTEXTO_DE_PRUEBA = `import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { RUTAS } from '../../src/plataforma/node/rutas.ts';
import { WEB } from './publicados.ts';
export const HUELLA = "'sha256-prueba'";
export function contexto() {
  const carpeta = join(WEB, 'motor');
  const archivos = existsSync(carpeta) ? readdirSync(carpeta, { recursive: true, withFileTypes: true }) : [];
  const motor = new Map(
    archivos
      .filter((entrada) => entrada.isFile())
      .map((entrada) => join(entrada.parentPath, entrada.name))
      .map((ruta) => ['motor/' + relative(carpeta, ruta).split(sep).join('/'), readFileSync(ruta)]),
  );
  return { web: WEB, paquete: RUTAS.paquete, motor };
}
`;
const REGISTRO = 'src/plataforma/extensiones-instaladas.ts';

const SERVICIO_DE_PRUEBA = await servicioConValores({
  ...VALORES_NEUTROS,
  CATALOGO: [['p.html', createHash('sha256').update(P_HTML).digest('hex'), 'instalar']],
});

export function entradaDePrueba(): Record<string, string> {
  return { 'p.html': P_HTML, 'service-worker.js': SERVICIO_DE_PRUEBA };
}

function preparar(raiz: string, archivos: Readonly<Record<string, string>>): void {
  const fuentes = fuentesQueImporta(RAIZ, ENTRADAS, new Set([...ENLAZADOS, REGISTRO]));
  for (const archivo of [...new Set([...fuentes, ...DATOS])]) {
    mkdirSync(dirname(join(raiz, archivo)), { recursive: true });
    copyFileSync(join(RAIZ, archivo), join(raiz, archivo));
  }
  for (const archivo of ENLAZADOS) {
    mkdirSync(dirname(join(raiz, archivo)), { recursive: true });
    symlinkSync(join(RAIZ, archivo), join(raiz, archivo));
  }
  mkdirSync(join(raiz, 'datos'));
  writeFileSync(join(raiz, 'datos/manifiesto.json'), '{}');
  writeFileSync(join(raiz, 'package.json'), '{"type":"module"}');
  writeFileSync(join(raiz, REGISTRO), '');
  writeFileSync(join(raiz, 'herramientas/web/contexto-de-prueba.ts'), CONTEXTO_DE_PRUEBA);
  writeFileSync(
    join(raiz, 'tsconfig.navegador.json'),
    JSON.stringify({ extends: join(RAIZ, 'tsconfig.navegador.json') }),
  );
  for (const [archivo, texto] of Object.entries(archivos)) {
    mkdirSync(dirname(join(raiz, 'web', archivo)), { recursive: true });
    writeFileSync(join(raiz, 'web', archivo), texto);
  }
}

export function copiaAislada(archivos: Readonly<Record<string, string>>, programa: string): string {
  const raiz = mkdtempSync(join(tmpdir(), 'Mis documentos Año 2026-copia-'));
  try {
    preparar(raiz, archivos);
    const entrada = join(raiz, 'herramientas/web/fixture.ts');
    writeFileSync(entrada, programa);
    return execFileSync(process.execPath, [entrada], { cwd: tmpdir(), encoding: 'utf8', timeout: PLAZO_MS });
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
}
