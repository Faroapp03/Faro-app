import fs from 'node:fs';
import { registerHooks, syncBuiltinESMExports } from 'node:module';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DESTINO = process.env.FARO_TRAZA_DATOS;
const RAIZ = fileURLToPath(new URL('../', import.meta.url));
export const CARPETAS_TRAZADAS = [
  'datos/',
  'web/datos/',
  'web/recursos/',
  '.web-local/web/datos/',
  '.web-local/web/paquete/',
  '.web-local/web/recursos/',
  'var/actualizacion/validados/',
];
const ORIGINALES = { appendFileSync: fs.appendFileSync, realpathSync: fs.realpathSync.native };

export function rutaTrazada(raiz: string, ruta: string): string | null {
  const relativa = relative(raiz, ruta).split(sep).join('/');
  if (/^(?:\.web-local\/)?web\/recursos\/.*\.js$/.test(relativa)) {
    return null;
  }
  return CARPETAS_TRAZADAS.some((carpeta) => `${relativa}/`.startsWith(carpeta)) ? relativa : null;
}

function pruebaDelProceso(): string | undefined {
  if (process.env.FARO_TRAZA_PRUEBA) {
    return process.env.FARO_TRAZA_PRUEBA;
  }
  const pruebas = process.argv.filter((argumento) => /\.test\.(?:ts|js|mjs)$/.test(argumento));
  if (pruebas.length !== 1 || pruebas[0] === undefined) {
    return undefined;
  }
  const prueba = relative(RAIZ, resolve(pruebas[0])).split(sep).join('/');
  process.env.FARO_TRAZA_PRUEBA = prueba;
  return prueba;
}

const vistas = new Set<string>();

function anotar(objetivo: unknown): void {
  const prueba = pruebaDelProceso();
  if (DESTINO === undefined || prueba === undefined) {
    return;
  }
  let ruta: string;
  if (typeof objetivo === 'string') {
    ruta = objetivo.startsWith('file:') ? fileURLToPath(objetivo) : resolve(objetivo);
  } else if (objetivo instanceof URL && objetivo.protocol === 'file:') {
    ruta = fileURLToPath(objetivo);
  } else {
    return;
  }
  let real = ruta;
  try {
    real = ORIGINALES.realpathSync(ruta);
  } catch {}
  const trazada = rutaTrazada(RAIZ, real) ?? rutaTrazada(RAIZ, ruta);
  if (trazada !== null && !vistas.has(trazada)) {
    vistas.add(trazada);
    ORIGINALES.appendFileSync(DESTINO, `${prueba}\t${trazada}\n`);
  }
}

function envolver(objeto: Record<string, unknown>, nombres: readonly string[]): void {
  for (const nombre of nombres) {
    const original = objeto[nombre];
    if (typeof original === 'function') {
      objeto[nombre] = function (this: unknown, ...argumentos: unknown[]) {
        anotar(argumentos[0]);
        return Reflect.apply(original, this, argumentos);
      };
    }
  }
}

if (DESTINO !== undefined) {
  const lecturas = ['readFile', 'open', 'readdir', 'opendir', 'copyFile', 'cp', 'stat', 'access'];
  envolver(fs as unknown as Record<string, unknown>, [
    ...lecturas,
    ...lecturas.map((nombre) => `${nombre}Sync`),
    'existsSync',
    'createReadStream',
  ]);
  envolver(fs.promises as unknown as Record<string, unknown>, lecturas);
  syncBuiltinESMExports();
  registerHooks({
    load(url, contexto, siguiente) {
      anotar(url);
      return siguiente(url, contexto);
    },
  });
}
