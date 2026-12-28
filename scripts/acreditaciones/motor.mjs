import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { RUTAS } from '../../src/plataforma/node/rutas.ts';

const LONGITUD_HUELLA = 16;
const COMPRESION_MAXIMA = 9;
const fuentes = import.meta.dirname;
const raiz = resolve(RUTAS.raiz);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest();
const corta = (bytes) => sha256(bytes).toString('hex').slice(0, LONGITUD_HUELLA);
const opciones = {
  absWorkingDir: raiz,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
  minify: true,
  charset: 'utf8',
  target: 'es2022',
  treeShaking: true,
  legalComments: 'inline',
};

async function compilar(entrada, define, plugins = []) {
  const cliente = entrada === 'buscar.mjs' ? { minify: false, external: ['../confianza.js'] } : {};
  const salida = await build({ ...opciones, ...cliente, entryPoints: [join(fuentes, entrada)], define, plugins });
  return salida.outputFiles[0].contents;
}

// El grafo del motor decide qué diccionarios se necesitan. Solo los del propio motor
// y el listado de nombres del paquete verificado pasan al binario.
async function diccionarios(nombres) {
  const analisis = await build({ ...opciones, entryPoints: [join(fuentes, 'algoritmo.mjs')], metafile: true });
  const entrada = Object.values(analisis.metafile.outputs)[0].inputs;
  const rutas = Object.keys(entrada)
    .filter((ruta) => ruta.endsWith('.json') && entrada[ruta].bytesInOutput > 0)
    .sort();
  const indices = new Map(rutas.map((ruta, i) => [resolve(raiz, ruta), i]));
  const archivos = rutas.map((ruta) => {
    if (ruta === 'datos/nombres.json') {
      return nombres;
    }
    if (!ruta.startsWith('motores/ocupaciones/') || ruta.includes('..')) {
      throw new Error(`Diccionario ajeno al motor de ocupaciones: ${ruta}`);
    }
    return JSON.parse(readFileSync(join(raiz, ruta), 'utf8'));
  });
  return { archivos, indices };
}

function sustituirDiccionarios(indices) {
  return {
    name: 'diccionarios-en-paquete',
    setup(contexto) {
      contexto.onLoad({ filter: /\.json$/ }, ({ path }) => {
        const indice = indices.get(path);
        if (indice === undefined) {
          return;
        }
        return {
          loader: 'js',
          resolveDir: fuentes,
          contents: `import { recurso } from './recursos.mjs'; export default recurso(${indice});`,
        };
      });
    },
  };
}

export async function empaquetarMotor(datos, nombres) {
  const { archivos, indices } = await diccionarios(nombres);
  const bytes = gzipSync(JSON.stringify([datos, archivos]), { level: COMPRESION_MAXIMA });
  const binario = `ocupaciones-${corta(bytes)}.bin`;
  const hilo = await compilar(
    'hilo.mjs',
    {
      'import.meta.archivoDatos': JSON.stringify(`./${binario}`),
      'import.meta.integridadDatos': JSON.stringify(`sha256-${sha256(bytes).toString('base64')}`),
    },
    [sustituirDiccionarios(indices)],
  );
  const motor = `motor-${corta(hilo)}.js`;
  // El empaquetador conserva como base la URL original scripts/acreditaciones/buscar.js.
  const buscar = await compilar('buscar.mjs', {
    'import.meta.archivoHilo': JSON.stringify(`../../motor-oficios/${motor}`),
  });
  return new Map([
    [`motor-oficios/${binario}`, bytes],
    [`motor-oficios/${motor}`, hilo],
    ['motor-oficios/buscar.js', buscar],
  ]);
}
