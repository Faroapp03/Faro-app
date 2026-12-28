import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { EXTENSIONES } from '../src/plataforma/extensiones.ts';
import type { Paso } from './ejecucion-del-paso.ts';
import { esFotoDelPaquete } from './fotos-del-paquete.ts';
import { OMISIONES_DE_LA_GLOBAL, OMISIONES_SIN_EXTENSIONES } from './resumen-pruebas.ts';
import {
  ejecutarPaso,
  exigirPruebasEjecutadas,
  listarPruebas,
  PLAZO_SUITE_UNIDAD_MS,
  pasoPruebasDeUnidad,
} from './verificar.ts';

export const LISTA_MEDIDA = 'scripts/pruebas-que-leen-datos.json';
const PLAZO_MODULO_PYTHON_MS = 600_000;
const PRECARGA_TRAZA = new URL('./traza-de-datos.ts', import.meta.url).href;

export interface ListaMedida {
  readonly node: readonly string[];
  readonly python: readonly string[];
}

export function modulosDePruebasPython(raiz: string): readonly string[] {
  return readdirSync(join(raiz, 'plataforma_datos'), { recursive: true, withFileTypes: true })
    .filter((entrada) => entrada.isFile() && /^test_\w+\.py$/.test(entrada.name))
    .map((entrada) => relative(raiz, join(entrada.parentPath, entrada.name)).slice(0, -'.py'.length))
    .map((ruta) => ruta.split(sep).join('.'))
    .sort();
}

export function archivoDelModulo(raiz: string, modulo: string): string {
  return join(raiz, `${modulo.split('.').join('/')}.py`);
}

function entornoDeLaTraza(raiz: string, destino: string): Record<string, string> {
  return { FARO_TRAZA_DATOS: destino, PYTHONPATH: join(raiz, 'scripts/traza_datos'), FARO_PRUEBAS_SIN_RED: '1' };
}

const PRUEBA_DE_LA_SELECCION = 'pruebas/herramientas/verificar-datos.test.ts';
const PRESUPUESTO_EN_CALIDAD = new Set([
  'pruebas/navegadores/presupuesto-cifras.test.mjs',
  'pruebas/navegadores/presupuesto-limpieza.test.mjs',
  'pruebas/navegadores/presupuesto-plazo.test.mjs',
  'pruebas/navegadores/presupuesto-proceso.test.mjs',
  'pruebas/navegadores/presupuesto-servidor-cortes.test.mjs',
  'pruebas/navegadores/presupuesto-worker-oficial.test.mjs',
]);

export function presupuestoEnCalidad(raiz: string, archivo: string): boolean {
  return PRESUPUESTO_EN_CALIDAD.has(relative(raiz, archivo).split(sep).join('/'));
}

function fueraDeLaMedicion(raiz: string, archivo: string): boolean {
  return (
    archivo === join(raiz, PRUEBA_DE_LA_SELECCION) || presupuestoEnCalidad(raiz, archivo) || esFotoDelPaquete(archivo)
  );
}

async function medirNode(raiz: string, destino: string): Promise<void> {
  const archivos = listarPruebas(raiz).filter((archivo) => !fueraDeLaMedicion(raiz, archivo));
  const paso = pasoPruebasDeUnidad(archivos);
  const entorno = paso.entorno ?? {};
  const salida = await ejecutarPaso(
    {
      ...paso,
      entorno: {
        ...entorno,
        ...entornoDeLaTraza(raiz, destino),
        NODE_OPTIONS: `${entorno.NODE_OPTIONS ?? ''} --import=${PRECARGA_TRAZA}`.trim(),
      },
    },
    raiz,
    PLAZO_SUITE_UNIDAD_MS,
  );
  const admitidas = EXTENSIONES.length ? OMISIONES_DE_LA_GLOBAL : OMISIONES_SIN_EXTENSIONES;
  exigirPruebasEjecutadas(salida, { raiz, archivos, admitidas });
}

async function medirPython(raiz: string, destino: string): Promise<void> {
  const medibles = modulosDePruebasPython(raiz).filter((modulo) => !esFotoDelPaquete(archivoDelModulo(raiz, modulo)));
  for (const modulo of medibles) {
    const paso: Paso = {
      nombre: `Python ${modulo}`,
      comando: join(raiz, '.venv/bin/python'),
      argumentos: ['-m', 'unittest', modulo],
      entorno: { ...entornoDeLaTraza(raiz, destino), FARO_TRAZA_PRUEBA: modulo },
    };
    await ejecutarPaso(paso, raiz, PLAZO_MODULO_PYTHON_MS);
  }
}

export function listaDeLaTraza(traza: string): ListaMedida {
  const pruebas = new Set(
    traza
      .split('\n')
      .filter(Boolean)
      .map((linea) => linea.split('\t')[0] ?? ''),
  );
  const ordenadas = [...pruebas].filter(Boolean).sort();
  return {
    node: ordenadas.filter((prueba) => prueba.includes('/')),
    python: ordenadas.filter((prueba) => !prueba.includes('/')),
  };
}

export async function medirPruebasDeDatos(raiz: string): Promise<void> {
  const carpeta = mkdtempSync(join(tmpdir(), 'faro-traza-datos-'));
  try {
    const destino = join(carpeta, 'traza.tsv');
    writeFileSync(destino, '');
    await medirNode(raiz, destino);
    await medirPython(raiz, destino);
    const lista = listaDeLaTraza(readFileSync(destino, 'utf8'));
    writeFileSync(join(raiz, LISTA_MEDIDA), `${JSON.stringify(lista, null, 2)}\n`);
    console.log(`${LISTA_MEDIDA}: ${lista.node.length} pruebas Node y ${lista.python.length} módulos Python`);
  } finally {
    rmSync(carpeta, { recursive: true, force: true });
  }
}
