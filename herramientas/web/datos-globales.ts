import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerDatosGlobales } from '../../src/datos-globales/datos.ts';
import { formatearTextoConBiome } from '../comun/archivos.ts';
import { ejecutar, orden } from '../comun/opciones.ts';

const RAIZ = new URL('../../', import.meta.url);
const USO = 'node herramientas/web/datos-globales.ts [--comprobar]';
export const PUBLICACIONES_GLOBALES = {
  'src/comun/json.ts': 'web/scripts/json.js',
  'src/datos-globales/contrato.ts': 'web/scripts/datos-globales/contrato.js',
  'src/datos-globales/calculados.ts': 'web/scripts/datos-globales/calculados.js',
  'src/datos-globales/datos.ts': 'web/scripts/datos-globales/datos.js',
  'datos/globales/datos-globales.json': 'web/datos/datos-globales.json',
} as const;
const RUTAS_PUBLICADAS = {
  '../comun/json.ts': '../json.js',
  './contrato.ts': './contrato.js',
  './calculados.ts': './calculados.js',
} as const;

function datosPublicables(texto: string): string {
  const valor: unknown = JSON.parse(texto);
  if (leerDatosGlobales(valor).muestra) {
    throw new Error('Los datos globales de muestra no se publican');
  }
  return texto;
}

function javascriptPublicado(texto: string, destino: string): string {
  let javascript = stripTypeScriptTypes(texto);
  for (const [origen, publicado] of Object.entries(RUTAS_PUBLICADAS)) {
    javascript = javascript.replaceAll(`'${origen}'`, `'${publicado}'`);
  }
  return formatearTextoConBiome(javascript, destino);
}

export function artefactosGlobales(raiz: URL = RAIZ): ReadonlyMap<URL, string> {
  const artefactos = new Map<URL, string>();
  for (const [origen, destino] of Object.entries(PUBLICACIONES_GLOBALES)) {
    const texto = readFileSync(new URL(origen, raiz), 'utf8');
    const contenido = origen.endsWith('.json') ? datosPublicables(texto) : javascriptPublicado(texto, destino);
    artefactos.set(new URL(destino, raiz), contenido);
  }
  return artefactos;
}

function principal(): void {
  const { values } = orden(USO).leer({ options: { comprobar: { type: 'boolean' } } });
  for (const [archivo, contenido] of artefactosGlobales()) {
    if (values.comprobar) {
      if (readFileSync(archivo, 'utf8') !== contenido) {
        throw new Error(`Publicación desactualizada: ${fileURLToPath(archivo)}`);
      }
    } else {
      mkdirSync(dirname(fileURLToPath(archivo)), { recursive: true });
      writeFileSync(archivo, contenido);
    }
  }
  console.log(values.comprobar ? 'Datos globales publicados al día' : 'Artefactos locales de datos globales generados');
}

if (import.meta.main) {
  await ejecutar(principal, 'Datos globales');
}
