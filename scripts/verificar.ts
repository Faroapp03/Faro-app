import { existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTENSIONES } from '../src/plataforma/extensiones.ts';
import { comprobarBaseEsco, resumenDeLaBaseEsco } from './base-esco.ts';
import { MOTIVO_TABLA, omitirTablaCambra } from './cambra-privada.ts';
import { comprobarControladorDeVideo } from './controlador-de-video.ts';
import { ejecutarPaso as ejecutarConPlazo, type Paso } from './ejecucion-del-paso.ts';
import { conFirefox, type EntornoFirefox, VARIABLES_EXCLUIDAS } from './entorno-firefox.ts';
import { codigoDeSalida, FalloDeComprobacion } from './fallo-de-comprobacion.ts';
import { claveDePrueba } from './orden-pruebas.ts';
import { PLAZO_SUITE_NAVEGADOR_MS, PLAZO_SUITE_UNIDAD_MS } from './plazos-de-las-suites.ts';
import { ordenDelEnsayo, tipoPruebaMjs } from './pruebas-mjs.ts';
import {
  exigirPruebasEjecutadas,
  exigirPruebasNavegadorEjecutadas,
  OMISIONES_DE_LA_GLOBAL,
  OMISIONES_SIN_EXTENSIONES,
} from './resumen-pruebas.ts';
import { pasosDeTipos } from './tipos.ts';

export type { Paso } from './ejecucion-del-paso.ts';
export { codigoDeSalida, FalloDeComprobacion } from './fallo-de-comprobacion.ts';
export { PLAZO_SUITE_NAVEGADOR_MS, PLAZO_SUITE_UNIDAD_MS } from './plazos-de-las-suites.ts';
export { exigirPruebasEjecutadas, exigirPruebasNavegadorEjecutadas } from './resumen-pruebas.ts';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const PRUEBAS_DE_EXTENSIONES = EXTENSIONES.map(({ carpetaDePruebas }) => carpetaDePruebas);
const PLAZO_POR_PASO_MS = 120_000;
export const PLAZO_SUITE_PYTHON_MS = 4_500_000;
const CODIGO_EXITO = 0;
const CODIGO_USO_INVALIDO = 2;
const NODE_MAYOR_MINIMO = 24;
const NODE_MENOR_MINIMO = 22;
const NODE_PARCHE_MINIMO = 3;
const NODE_VERSION_MINIMA = `${NODE_MAYOR_MINIMO}.${NODE_MENOR_MINIMO}.${NODE_PARCHE_MINIMO}`;

export function ejecutarPaso(paso: Paso, raiz: string, plazoMs: number = PLAZO_POR_PASO_MS): Promise<string> {
  return ejecutarConPlazo(paso, raiz, plazoMs);
}

function carpetasDePruebas(raiz: string): readonly string[] {
  const motores = join(raiz, 'motores');
  const deMotores = existsSync(motores)
    ? readdirSync(motores, { withFileTypes: true })
        .filter((entrada) => entrada.isDirectory())
        .map((entrada) => join(motores, entrada.name, 'pruebas'))
        .filter((carpeta) => existsSync(carpeta))
        .sort()
    : [];
  const deExtensiones = PRUEBAS_DE_EXTENSIONES.map((carpeta) => join(raiz, carpeta)).filter(existsSync);
  return [join(raiz, 'pruebas'), ...deMotores, ...deExtensiones];
}

const NAVEGADORES_TYPESCRIPT = new Set([
  'pruebas/web-publicacion/barrera-descarga.test.ts',
  'pruebas/web-publicacion/humo-de-datos.test.ts',
]);

function agregarPrueba(raiz: string, archivo: string, unidad: string[], navegador: string[]): void {
  const ruta = relative(raiz, archivo).split(sep).join('/');
  if (NAVEGADORES_TYPESCRIPT.has(ruta)) {
    navegador.push(archivo);
    return;
  }
  if (!archivo.endsWith('.test.mjs')) {
    unidad.push(archivo);
    return;
  }
  const tipo = tipoPruebaMjs(ruta, PRUEBAS_DE_EXTENSIONES);
  if (tipo === 'navegador') {
    navegador.push(archivo);
  } else if (tipo === 'unidad') {
    unidad.push(archivo);
  } else if (tipo === 'ensayo') {
    if (!ordenDelEnsayo(raiz, ruta)) {
      throw new FalloDeComprobacion(`Ensayo de navegador sin su orden en package.json: ${ruta}`);
    }
  } else {
    throw new FalloDeComprobacion(`Prueba mjs sin clasificar: ${ruta}`);
  }
}

function clasificarPruebas(raiz: string): { unidad: string[]; navegador: string[] } {
  const unidad: string[] = [];
  const navegador: string[] = [];
  for (const carpeta of carpetasDePruebas(raiz)) {
    for (const entrada of readdirSync(carpeta, { recursive: true, withFileTypes: true })) {
      if (!entrada.isFile() || !/\.test\.(ts|js|mjs)$/.test(entrada.name)) {
        continue;
      }
      const archivo = join(entrada.parentPath, entrada.name);
      agregarPrueba(raiz, archivo, unidad, navegador);
    }
  }
  return {
    unidad: unidad.sort((a, b) => {
      const primero = claveDePrueba(raiz, a);
      const segundo = claveDePrueba(raiz, b);
      return primero < segundo ? -1 : Number(primero > segundo);
    }),
    navegador: navegador.sort(),
  };
}

export function listarPruebas(raiz: string): readonly string[] {
  const { unidad } = clasificarPruebas(raiz);
  if (!unidad.length) {
    throw new FalloDeComprobacion('No hay archivos de pruebas propias');
  }
  return unidad;
}

export function listarPruebasNavegador(raiz: string): readonly string[] {
  return clasificarPruebas(raiz).navegador;
}

export function exigirVersionNode(version: string): void {
  const [mayor = -1, menor = -1, parche = -1] = version.split('.').map(Number);
  const formatoValido = /^\d+\.\d+\.\d+$/.test(version);
  const versionAdmitida =
    mayor === NODE_MAYOR_MINIMO &&
    (menor > NODE_MENOR_MINIMO || (menor === NODE_MENOR_MINIMO && parche >= NODE_PARCHE_MINIMO));
  if (!formatoValido || !versionAdmitida) {
    throw new FalloDeComprobacion(
      `Se requiere Node >=${NODE_VERSION_MINIMA} <${NODE_MAYOR_MINIMO + 1} para los resúmenes de pruebas y las correcciones de seguridad; recibido ${version}`,
    );
  }
}

export async function prepararLasFirmas(): Promise<void> {
  const { entornoParaConstruirSinPublicar } = await import('../herramientas/firmas/raiz-de-prueba.ts');
  Object.assign(process.env, entornoParaConstruirSinPublicar());
}

function pasoNode(nombre: string, argumentos: readonly string[]): Paso {
  return { nombre, comando: process.execPath, argumentos };
}

export function pasosDeCodigo(raiz: string): readonly Paso[] {
  const python = join(raiz, '.venv/bin/python');
  return [
    ...pasosDeTipos(raiz),
    pasoNode('Biome', [join(raiz, 'node_modules/@biomejs/biome/bin/biome'), 'check', '--error-on-warnings', '.']),
    pasoNode('Vectores del móvil y procedencia', ['herramientas/vectores-movil/empaquetar.ts', '--comprobar']),
    pasoNode('Clasificador, procedencia y paridad Python', [
      'herramientas/clasificador-movil/empaquetar.ts',
      '--comprobar',
    ]),
    pasoNode('Informe de ejemplo', ['herramientas/web/informe-ejemplo.ts', '--comprobar']),
    pasoNode('Utilidades web compartidas', ['herramientas/web/comunes.ts', '--comprobar']),
    pasoNode('Publicación de datos globales', ['herramientas/web/datos-globales.ts', '--comprobar']),
    pasoNode('Publicación de Biblioteca', ['herramientas/web/lecturas.ts', '--comprobar']),
    pasoNode('Contrato OpenAPI y protocolo web', ['herramientas/api/openapi.ts', '--comprobar']),
    pasoNode('Fuentes de la web sin generados', ['herramientas/web/preparar.ts', '--comprobar']),
    pasoNode('Web local: construcción, integridad, copia sin conexión y artefactos', [
      'herramientas/web/construir.ts',
      '--local',
    ]),
    pasoNode('Construcción y aislamiento Cloudflare', ['herramientas/cloudflare/comprobar-construccion.ts']),
    pasoNode('Huellas CSP de la portada', ['herramientas/cloudflare/actualizar-portada.ts', '--comprobar']),
    pasoNode('Huellas CSP de la pantalla de acceso', [
      'herramientas/cloudflare/actualizar-acceso-web.ts',
      '--comprobar',
    ]),
    {
      nombre: 'Python y SQLite con FTS5',
      comando: python,
      argumentos: ['-I', '-B', join(raiz, 'plataforma_datos/comun/entorno_python.py')],
    },
    { nombre: 'Ruff', comando: python, argumentos: ['-m', 'ruff', 'check', '.'] },
    { nombre: 'Formato Python', comando: python, argumentos: ['-m', 'ruff', 'format', '--check', '.'] },
  ];
}

export async function probarPython(raiz: string): Promise<string> {
  return ejecutarPaso(
    {
      nombre: 'Pruebas Python',
      comando: join(raiz, '.venv/bin/python'),
      argumentos: [join(raiz, 'scripts/pruebas_python.py')],
    },
    raiz,
    PLAZO_SUITE_PYTHON_MS,
  );
}

export const PRECARGA_SIN_RED = new URL('../pruebas/ayudas/sin-red.ts', import.meta.url).href;
export const PRECARGA_MOTOR = new URL('../pruebas/ayudas/motor-construido.ts', import.meta.url).href;

export function pasoPruebasPropias(archivos: readonly string[], concurrencia = 2): Paso {
  const previas = process.env.NODE_OPTIONS?.trim();
  return {
    ...pasoNode('Pruebas propias', [
      '--test',
      `--test-reporter=${new URL('./registro-pruebas.ts', import.meta.url).href}`,
      `--test-concurrency=${concurrencia}`,
      '--test-isolation=process',
      `--test-timeout=${PLAZO_POR_PASO_MS}`,
      ...archivos,
    ]),
    diagnosticosSeparados: true,
    entorno: {
      NODE_OPTIONS: [previas, `--import=${PRECARGA_SIN_RED}`, `--import=${PRECARGA_MOTOR}`].filter(Boolean).join(' '),
    },
  };
}

export function pasoPruebasDeUnidad(archivos: readonly string[], concurrencia = 2): Paso {
  return { ...pasoPruebasPropias(archivos, concurrencia), excluir: ['FARO_CONSTRUCCION'] };
}

export function pasoPruebasNavegador(archivos: readonly string[], entornoFirefox: EntornoFirefox): Paso {
  const paso = pasoPruebasPropias(archivos);
  return {
    ...paso,
    nombre: 'Pruebas de navegador',
    argumentos: paso.argumentos.map((argumento) =>
      argumento === '--test-concurrency=2' ? '--test-concurrency=1' : argumento,
    ),
    entorno: { ...paso.entorno, ...entornoFirefox },
    excluir: VARIABLES_EXCLUIDAS,
  };
}

export function pasoNavegadorEnImagen(paso: Paso, raiz: string): Paso {
  return {
    ...paso,
    comando: 'bash',
    argumentos: [join(raiz, 'herramientas/mantenimiento/navegadores-en-imagen.sh'), ...paso.argumentos],
    entorno: { ...paso.entorno, FARO_NODE_IMAGEN: paso.comando },
  };
}

async function probarNavegador(raiz: string, navegador: readonly string[]): Promise<void> {
  if (!navegador.length) {
    throw new FalloDeComprobacion('No hay pruebas de navegador');
  }
  comprobarControladorDeVideo();
  await conFirefox(tmpdir(), async (entorno) => {
    const paso = pasoPruebasNavegador(navegador, entorno);
    const enImagen = process.env.FARO_NAVEGADORES_EN_IMAGEN === 'si';
    const orden = enImagen ? pasoNavegadorEnImagen(paso, raiz) : paso;
    const salida = await ejecutarPaso(orden, raiz, PLAZO_SUITE_NAVEGADOR_MS);
    exigirPruebasNavegadorEjecutadas(salida, navegador);
    console.log(salida.trim());
  });
}

export function pruebasNavegadorPedidas(raiz: string, pedidas: readonly string[]): readonly string[] {
  const suite = new Set(listarPruebasNavegador(raiz));
  const archivos = pedidas.map((ruta) => resolve(ruta));
  const ajenas = archivos.filter((archivo) => !suite.has(archivo));
  if (!archivos.length || ajenas.length) {
    throw new FalloDeComprobacion(
      `No son pruebas de navegador de la suite: ${ajenas.join(', ') || 'ninguna indicada'}`,
    );
  }
  return archivos;
}

async function probar(raiz: string): Promise<void> {
  const archivos = listarPruebas(raiz);
  const salida = await ejecutarPaso(pasoPruebasDeUnidad(archivos), raiz, PLAZO_SUITE_UNIDAD_MS);
  const comunes = EXTENSIONES.length ? OMISIONES_DE_LA_GLOBAL : OMISIONES_SIN_EXTENSIONES;
  const admitidas = omitirTablaCambra(raiz)
    ? { ...comunes, 'pruebas/paquetes/exposicion-cambra.test.ts': { omitidas: 1, motivo: MOTIVO_TABLA } }
    : comunes;
  exigirPruebasEjecutadas(salida, { raiz, archivos, admitidas });
  console.log(salida.trim());
  await probarNavegador(raiz, listarPruebasNavegador(raiz));
  console.log((await probarPython(raiz)).trim());
}

export async function terminarConCodigo(tarea: () => Promise<void>): Promise<void> {
  try {
    await tarea();
    process.exitCode = CODIGO_EXITO;
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'La comprobación ha fallado');
    process.exitCode = codigoDeSalida(error);
  }
  console.error(`Código de salida de la verificación: ${process.exitCode}`);
}

export async function principal(raiz: string, argumentos: readonly string[]): Promise<void> {
  exigirVersionNode(process.versions.node);
  await prepararLasFirmas();
  if (argumentos[0] === '--navegador') {
    await probarNavegador(raiz, pruebasNavegadorPedidas(raiz, argumentos.slice(1)));
    return;
  }
  const soloPruebas = argumentos.length === 1 && argumentos[0] === '--pruebas';
  if (argumentos.length !== 0 && !soloPruebas) {
    throw new FalloDeComprobacion(
      'Uso: npm run verificar, npm test, o node scripts/verificar.ts --navegador <pruebas de navegador>',
      { codigo: CODIGO_USO_INVALIDO },
    );
  }
  console.log(resumenDeLaBaseEsco(await comprobarBaseEsco(raiz)));
  if (!soloPruebas) {
    for (const paso of pasosDeCodigo(raiz)) {
      const salida = await ejecutarPaso(paso, raiz);
      console.log(`${paso.nombre}: correcto${salida.trim() ? `\n${salida.trim()}` : ''}`);
    }
  }
  await probar(raiz);
}

if (import.meta.main) {
  await terminarConCodigo(() => principal(RAIZ, process.argv.slice(2)));
}
