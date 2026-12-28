import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statfsSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTENSIONES } from '../src/plataforma/extensiones.ts';
import { comprobarBaseEsco, resumenDeLaBaseEsco } from './base-esco.ts';
import type { Paso } from './ejecucion-del-paso.ts';
import { FalloDeComprobacion } from './fallo-de-comprobacion.ts';
import { esFotoDelPaquete } from './fotos-del-paquete.ts';
import {
  archivoDelModulo,
  LISTA_MEDIDA,
  type ListaMedida,
  medirPruebasDeDatos,
  modulosDePruebasPython,
  presupuestoEnCalidad,
} from './medir-pruebas-de-datos.ts';
import {
  DURACIONES_PYTHON,
  type LoteDePython,
  leerDuracionesPython,
  PROCESOS_DE_PYTHON,
  repartirPruebasPython,
} from './reparto-de-pruebas-python.ts';
import { OMISIONES_DE_LA_GLOBAL, OMISIONES_SIN_EXTENSIONES } from './resumen-pruebas.ts';
import {
  ejecutarLotesConUnaPlazaOcupada,
  ejecutarUnidadesDeDatos,
  type PlazaAdelantada,
  plazoRestante,
  presupuestoDeDatos,
  segundosPendientes,
} from './solapar-pruebas-de-datos.ts';
import {
  ejecutarPaso,
  exigirPruebasEjecutadas,
  exigirVersionNode,
  listarPruebas,
  PLAZO_SUITE_UNIDAD_MS,
  pasoPruebasDeUnidad,
  pasoPruebasPropias,
  prepararLasFirmas,
  terminarConCodigo,
} from './verificar.ts';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const PLAZO_PYTHON_MS = 2_700_000;
export const HUMO_DE_DATOS = 'pruebas/web-publicacion/humo-de-datos.test.ts';
const PLAZO_HUMO_MS = 300_000;
const CODIGO_USO_INVALIDO = 2;
const CARPETAS_DEL_PAQUETE = ['datos/', 'web/datos/', 'web/recursos/', 'var/actualizacion/validados/'];
const CARPETAS_DE_DATOS = CARPETAS_DEL_PAQUETE.filter((carpeta) => carpeta !== 'web/recursos/');
const PYTHON_EN_VERDE = /^Ran ([1-9]\d*) tests? in [\d.]+s\s+OK$/m;
const VARIABLES_DE_TEMPORALES = ['TMPDIR', 'TEMP', 'TMP'] as const;

export function pasosDeDatos(): readonly Paso[] {
  const node = (nombre: string, argumentos: readonly string[]): Paso => ({
    nombre,
    comando: process.execPath,
    argumentos,
  });
  return [
    node('Vectores del móvil y procedencia', ['herramientas/vectores-movil/empaquetar.ts', '--comprobar']),
    node('Clasificador, procedencia y paridad Python', [
      'herramientas/clasificador-movil/empaquetar.ts',
      '--comprobar',
    ]),
    node('Informe de ejemplo', ['herramientas/web/informe-ejemplo.ts', '--comprobar']),
    node('Publicación de datos globales', ['herramientas/web/datos-globales.ts', '--comprobar']),
    node('Publicación de Biblioteca', ['herramientas/web/lecturas.ts', '--comprobar']),
    node('Construcción y aislamiento Cloudflare', ['herramientas/cloudflare/comprobar-construccion.ts']),
  ];
}

function importacionesRelativas(codigo: string): string[] {
  return [...codigo.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)].map(([, ruta]) => ruta ?? '');
}

function esDeLasPruebas(ruta: string): boolean {
  return ruta.startsWith('pruebas/') || ruta.includes('/pruebas/');
}

function leeElPaquete(raiz: string, ruta: string, codigo: string, carpetas = CARPETAS_DEL_PAQUETE): boolean {
  for (const [, escrita = ''] of codigo.matchAll(/['"`]((?:\.\.?\/)+[^'"`$]*)['"`]/g)) {
    const destino = `${relative(raiz, resolve(dirname(join(raiz, ruta)), escrita))
      .split(sep)
      .join('/')}/`;
    if (carpetas.some((carpeta) => destino.startsWith(carpeta))) {
      return true;
    }
  }
  const unidaALaRaiz = carpetas.includes('web/recursos/')
    ? /\bRAIZ\w*\s*,\s*['"`](?:datos|web\/datos|web\/recursos)[/'"`]/i
    : /\bRAIZ\w*\s*,\s*['"`](?:datos|web\/datos)[/'"`]/i;
  return unidaALaRaiz.test(codigo) || /\b(?:webConstruida|webLocalVigente|catalogoPublicado)\(/.test(codigo);
}

export function cierreDeLaPrueba(raiz: string, archivo: string): ReadonlyMap<string, string> {
  const vistas = new Map<string, string>();
  const pendientes = [relative(raiz, archivo).split(sep).join('/')];
  for (let ruta = pendientes.pop(); ruta !== undefined; ruta = pendientes.pop()) {
    if (vistas.has(ruta) || !esDeLasPruebas(ruta) || !existsSync(join(raiz, ruta))) {
      continue;
    }
    const codigo = readFileSync(join(raiz, ruta), 'utf8');
    vistas.set(ruta, codigo);
    for (const importada of importacionesRelativas(codigo)) {
      pendientes.push(posix.normalize(posix.join(posix.dirname(ruta), importada)));
    }
  }
  return vistas;
}

const ABRE_UN_NAVEGADOR = /\bfrom\s*['"]playwright-core['"]|import\(\s*['"]playwright-core['"]\s*\)/;

function listaMedida(raiz: string): ListaMedida {
  const ruta = join(raiz, LISTA_MEDIDA);
  return existsSync(ruta) ? (JSON.parse(readFileSync(ruta, 'utf8')) as ListaMedida) : { node: [], python: [] };
}

export function pruebasNodeDeDatos(raiz: string): readonly string[] {
  const medidas = new Set(listaMedida(raiz).node);
  return listarPruebas(raiz).filter(
    (archivo) =>
      !presupuestoEnCalidad(raiz, archivo) &&
      (medidas.has(relative(raiz, archivo).split(sep).join('/')) ||
        [...cierreDeLaPrueba(raiz, archivo)].some(([ruta, codigo]) => leeElPaquete(raiz, ruta, codigo))) &&
      !abreUnNavegador(raiz, archivo) &&
      !esFotoDelPaquete(archivo),
  );
}

export function leeLosDatosDelPaquete(raiz: string, archivo: string): boolean {
  return [...cierreDeLaPrueba(raiz, archivo)].some(([ruta, codigo]) =>
    leeElPaquete(raiz, ruta, codigo, CARPETAS_DE_DATOS),
  );
}

export function abreUnNavegador(raiz: string, archivo: string): boolean {
  return [...cierreDeLaPrueba(raiz, archivo).values()].some((codigo) => ABRE_UN_NAVEGADOR.test(codigo));
}

export function pruebasPythonDeDatos(raiz: string): readonly string[] {
  const medidos = new Set(listaMedida(raiz).python);
  return modulosDePruebasPython(raiz).filter((modulo) => {
    const archivo = archivoDelModulo(raiz, modulo);
    const leeElPaquete = medidos.has(modulo) || /\bRAIZ\w*\s*\/\s*"(?:datos|web)\b/.test(readFileSync(archivo, 'utf8'));
    return leeElPaquete && !esFotoDelPaquete(archivo);
  });
}

export function exigirPythonSinOmisiones(salida: string): number {
  const casos = PYTHON_EN_VERDE.exec(salida)?.[1];
  if (casos === undefined) {
    throw new FalloDeComprobacion('Las pruebas Python de los datos no se ejecutaron todas o omitieron alguna');
  }
  return Number(casos);
}

export const RELOJ_DEL_ENSAYO: readonly string[] = ['FARO_HOY', 'FARO_INSTANTE'];

export const TRAMOS_DE_LA_COMPOSICION = 'FARO_TRAMOS_DE_COMPOSICION';

export const FUERA_DE_LAS_PRUEBAS_PYTHON: readonly string[] = [...RELOJ_DEL_ENSAYO, TRAMOS_DE_LA_COMPOSICION];

export function pasoPruebasPythonDeDatos(raiz: string, modulos: readonly string[]): Paso {
  return {
    nombre: 'Pruebas Python de los datos',
    comando: join(raiz, '.venv/bin/python'),
    argumentos: ['-m', 'unittest', ...modulos],
    entorno: { PYTHONPATH: join(raiz, 'scripts/sin_red'), FARO_PRUEBAS_SIN_RED: '1' },
    excluir: FUERA_DE_LAS_PRUEBAS_PYTHON,
  };
}

export function pasoDePython(raiz: string, lote: LoteDePython, numero: number, temporal: string): Paso {
  const paso = pasoPruebasPythonDeDatos(raiz, lote.modulos);
  return {
    ...paso,
    nombre: `${paso.nombre}, proceso ${numero}`,
    entorno: {
      ...paso.entorno,
      ...Object.fromEntries(VARIABLES_DE_TEMPORALES.map((variable) => [variable, temporal])),
    },
  };
}

export function concluirProcesosDePython(resultados: readonly PromiseSettledResult<string>[]): number {
  const fallos: string[] = [];
  let casos = 0;
  resultados.forEach((resultado, indice) => {
    const titulo = `Pruebas Python de los datos, proceso ${indice + 1} de ${resultados.length}`;
    if (resultado.status === 'rejected') {
      fallos.push(`${titulo}:\n${resultado.reason instanceof Error ? resultado.reason.message : resultado.reason}`);
      return;
    }
    try {
      casos += exigirPythonSinOmisiones(resultado.value);
    } catch (error) {
      fallos.push(`${titulo}: ${(error as Error).message}\n${resultado.value.trim()}`);
    }
  });
  if (fallos.length) {
    throw new FalloDeComprobacion(fallos.join('\n\n'));
  }
  return casos;
}

export interface EtapaDePython {
  readonly plazaOcupada?: PlazaAdelantada | undefined;
  readonly plazoMs?: number | undefined;
}

export async function probarPythonEnProcesos(
  raiz: string,
  modulos: readonly string[],
  procesos = PROCESOS_DE_PYTHON,
  { plazaOcupada, plazoMs = PLAZO_PYTHON_MS }: EtapaDePython = {},
): Promise<number> {
  const { segundos } = leerDuracionesPython(raiz);
  const pendiente = segundosPendientes(plazaOcupada, segundos);
  const reparto = repartirPruebasPython(modulos, segundos, procesos, pendiente);
  if (reparto.sinDuracion.length) {
    console.warn(
      `Aviso: ${reparto.sinDuracion.join(', ')} no tiene duración medida en ${DURACIONES_PYTHON}; ` +
        `se reparte con la mediana (${reparto.mediana} s). Mídelo y añádelo.`,
    );
  }
  if (plazaOcupada) {
    console.log(
      `Pruebas Python de los datos: una de las ${procesos} plazas sigue ocupada por el proceso adelantado; ` +
        `el reparto le supone ${pendiente} s pendientes`,
    );
  }
  const area = mkdtempSync(join(tmpdir(), 'faro-pruebas-python-de-datos-'));
  const inicio = performance.now();
  try {
    const resultados = await ejecutarLotesConUnaPlazaOcupada(
      reparto.lotes,
      procesos,
      (lote, indice) => {
        const paso = pasoDePython(raiz, lote, indice + 1, join(area, `proceso-${indice + 1}`));
        const plazo = plazoRestante(plazoMs, performance.now() - inicio, paso.nombre);
        mkdirSync(join(area, `proceso-${indice + 1}`));
        console.log(
          `Pruebas Python de los datos, proceso ${indice + 1} de ${reparto.lotes.length}: ` +
            `${lote.modulos.length} módulos, ${lote.segundos} s medidos`,
        );
        return ejecutarPaso(paso, raiz, plazo);
      },
      plazaOcupada?.cierre,
    );
    const casos = concluirProcesosDePython(resultados);
    console.log(
      `Pruebas Python de los datos: ${casos} casos de ${modulos.length} módulos en ${reparto.lotes.length} procesos, sin omisiones`,
    );
    return casos;
  } finally {
    rmSync(area, { recursive: true, force: true });
  }
}

async function comprobarLosDatos(raiz: string): Promise<void> {
  exigirVersionNode(process.versions.node);
  console.log(resumenDeLaBaseEsco(await comprobarBaseEsco(raiz)));
  for (const paso of pasosDeDatos()) {
    const salida = await ejecutarPaso(paso, raiz);
    console.log(`${paso.nombre}: correcto${salida.trim() ? `\n${salida.trim()}` : ''}`);
  }
  const archivos = pruebasNodeDeDatos(raiz);
  const python = pruebasPythonDeDatos(raiz);
  if (!archivos.length || !python.length) {
    throw new FalloDeComprobacion('No hay pruebas que abran el paquete de datos');
  }
  const cpu = availableParallelism();
  const disco = statfsSync(tmpdir());
  const presupuesto = presupuestoDeDatos(cpu, process.availableMemory(), disco.bavail * disco.bsize);
  console.log(`Comprobaciones de datos con hasta ${presupuesto.node} procesos Node y ${presupuesto.python} de Python`);
  await ejecutarUnidadesDeDatos(
    python,
    presupuesto,
    async () => {
      const salida = await ejecutarPaso(pasoPruebasDeUnidad(archivos, presupuesto.node), raiz, PLAZO_SUITE_UNIDAD_MS);
      const todas = EXTENSIONES.length ? OMISIONES_DE_LA_GLOBAL : OMISIONES_SIN_EXTENSIONES;
      const elegidas = new Set(archivos.map((archivo) => relative(raiz, archivo).split(sep).join('/')));
      const admitidas = Object.fromEntries(Object.entries(todas).filter(([ruta]) => elegidas.has(ruta)));
      exigirPruebasEjecutadas(salida, { raiz, archivos, admitidas });
      console.log(`Pruebas Node de los datos: ${archivos.length} archivos`);
    },
    (modulos, procesos, plazaOcupada) => probarPythonEnProcesos(raiz, modulos, procesos, { plazaOcupada }),
  );
  if (process.env.FARO_HUMO_CHROMIUM !== '0') {
    await probarElHumo(raiz);
  }
}

async function probarElHumo(raiz: string): Promise<void> {
  const humo = [join(raiz, HUMO_DE_DATOS)];
  const paso = pasoPruebasPropias(humo);
  const argumentos = paso.argumentos.map((a) => (a === '--test-concurrency=2' ? '--test-concurrency=1' : a));
  const salida = await ejecutarPaso({ ...paso, nombre: 'Humo de datos en Chromium', argumentos }, raiz, PLAZO_HUMO_MS);
  exigirPruebasEjecutadas(salida, { raiz, archivos: humo, admitidas: {} });
  console.log('Humo de datos en Chromium: correcto');
}

async function principal(raiz: string, argumentos: readonly string[]): Promise<void> {
  await prepararLasFirmas();
  if (argumentos.length === 0) {
    return comprobarLosDatos(raiz);
  }
  if (argumentos.length === 1 && argumentos[0] === '--medir') {
    return medirPruebasDeDatos(raiz);
  }
  throw new FalloDeComprobacion('Uso: node scripts/verificar-datos.ts [--medir]', { codigo: CODIGO_USO_INVALIDO });
}

if (import.meta.main) {
  await terminarConCodigo(() => principal(RAIZ, process.argv.slice(2)));
}
