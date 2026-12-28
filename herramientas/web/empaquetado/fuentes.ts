import { readFileSync } from 'node:fs';
import { isAbsolute, join, posix, relative, sep } from 'node:path';
import { type Comment, parse } from 'acorn';
import type { Loader, OnResolveResult, Plugin } from 'esbuild';
import type { ImportacionCalculada } from '../../../src/plataforma/extension.ts';
import { RUTAS } from '../../../src/plataforma/node/rutas.ts';
import { argumentosCalculados, declarada, type Observada } from './importaciones-calculadas.ts';
import { FUENTE, LECTOR_EN_LA_WEB, type origenesDelLector, sinBarrilDelLector } from './lector.ts';

const AVISO_LEGAL = /@(?:license|preserve)\b|\bcopyright\b|\bSPDX\b/i;
const PAGINA = 'pagina';
const REPOSITORIO = 'repositorio';
const CARGADORES: Readonly<Record<string, Loader>> = { '.ts': 'ts', '.js': 'js', '.json': 'json' };
const RAIZ_DEL_PAQUETE = '__RAIZ_DEL_PAQUETE__';

export interface Observado {
  readonly calculadas: Observada[];
  readonly revisiones?: ReadonlyMap<string, Uint8Array>;
}
export interface LecturaDeZona {
  readonly web: string;
  readonly carpeta: string;
  readonly estables: ReadonlyMap<string, string>;
  readonly observado: Observado;
  readonly origenesDelLector: ReturnType<typeof origenesDelLector>;
}

export function desdeLaRaiz(web: string, ruta: string): string {
  return relative(web, ruta).split(sep).join('/');
}

function dentroDe(carpeta: string, ruta: string): boolean {
  const desde = relative(carpeta, ruta);
  return desde !== '' && !desde.startsWith('..') && !isAbsolute(desde);
}

function delRepositorio(web: string, ruta: string): OnResolveResult | undefined {
  if (dentroDe(web, ruta) || !dentroDe(RUTAS.raiz, ruta)) {
    return undefined;
  }
  return { path: desdeLaRaiz(RUTAS.raiz, ruta), namespace: REPOSITORIO };
}

export function moduloDePagina(modulos: readonly string[]): string {
  return `${PAGINA}:${JSON.stringify(modulos)}`;
}

function raizDesde(carpeta: string): string {
  return `new URL(${JSON.stringify('../'.repeat(carpeta.split('/').length))}, import.meta.url)`;
}

function avisosMarcados(codigo: string): string {
  const comentarios: Comment[] = [];
  parse(codigo, { ecmaVersion: 'latest', sourceType: 'module', onComment: comentarios });
  return comentarios
    .filter(({ value }) => AVISO_LEGAL.test(value) && !value.startsWith('!'))
    .map(({ value }) => `/*!${value.replaceAll('*/', '* /')}*/\n`)
    .join('');
}

function sustituida(
  codigo: string,
  argumento: string,
  declaracion: ImportacionCalculada | undefined,
  estables: ReadonlyMap<string, string>,
): string {
  const original = `import(${argumento})`;
  if (declaracion?.tratamiento === 'literal') {
    return codigo.replace(original, `import(${JSON.stringify(`./${posix.basename(declaracion.objetivo)}`)})`);
  }
  const estable = declaracion?.tratamiento === 'reintento' ? estables.get(declaracion.objetivo) : undefined;
  if (estable && argumento.startsWith('`./')) {
    const resto = argumento.slice(argumento.indexOf('#'));
    return codigo.replace(original, `import(new URL(\`${estable}${resto}, ${RAIZ_DEL_PAQUETE}).href)`);
  }
  return codigo;
}

function fuenteDeLaZona(zona: LecturaDeZona, ruta: string): string {
  const archivo = desdeLaRaiz(zona.web, ruta);
  const leido = sinBarrilDelLector(archivo, readFileSync(ruta, 'utf8'), zona.origenesDelLector);
  let codigo = leido;
  for (const argumento of argumentosCalculados(leido)) {
    zona.observado.calculadas.push({ archivo, argumento });
    codigo = sustituida(codigo, argumento, declarada({ archivo, argumento }), zona.estables);
  }
  const original = `new URL(${JSON.stringify(archivo)}, ${RAIZ_DEL_PAQUETE}).href`;
  codigo = codigo.replaceAll('import.meta.url', original).replaceAll(RAIZ_DEL_PAQUETE, raizDesde(zona.carpeta));
  return archivo.startsWith('terceros/') ? avisosMarcados(codigo) + codigo : codigo;
}

export function fuentesDeLaWeb(zona: LecturaDeZona): Plugin {
  const { web } = zona;
  return {
    name: 'fuentes-de-la-web',
    setup(compilacion) {
      compilacion.onResolve({ filter: new RegExp(`^${PAGINA}:`) }, ({ path }) => ({ path, namespace: PAGINA }));
      compilacion.onLoad({ filter: /.*/, namespace: PAGINA }, ({ path }) => ({
        contents: (JSON.parse(path.slice(`${PAGINA}:`.length)) as string[])
          .map((modulo) => `import ${JSON.stringify(join(web, modulo))};\n`)
          .join(''),
        resolveDir: web,
        loader: 'js',
      }));
      compilacion.onResolve({ filter: /lector\.js$/ }, ({ path, resolveDir }) =>
        desdeLaRaiz(web, join(resolveDir, path)) === LECTOR_EN_LA_WEB ? delRepositorio(web, FUENTE) : undefined,
      );
      compilacion.onResolve({ filter: /^\// }, ({ path }) => delRepositorio(web, path));
      compilacion.onResolve({ filter: /^\.\.?\//, namespace: REPOSITORIO }, ({ path, importer }) => ({
        path: posix.join(posix.dirname(importer), path),
        namespace: REPOSITORIO,
      }));
      compilacion.onLoad({ filter: /.*/, namespace: REPOSITORIO }, ({ path }) => ({
        contents: zona.observado.revisiones?.get(path) ?? readFileSync(join(RUTAS.raiz, path), 'utf8'),
        loader: CARGADORES[posix.extname(path)] ?? 'js',
        resolveDir: join(RUTAS.raiz, posix.dirname(path)),
      }));
      compilacion.onLoad({ filter: /\.js$/ }, ({ path }) => ({ contents: fuenteDeLaZona(zona, path), loader: 'js' }));
    },
  };
}
