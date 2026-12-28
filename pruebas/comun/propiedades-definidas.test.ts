import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

const HOJAS = 'web/estilos';
const GUIONES = ['web/scripts', 'src'];
const TABLA_DE_MEDIDAS = 'web/scripts/informe.js';

const USO = /\bvar\(\s*(--[\w-]+)/gu;
const DEFINICION = /(?:^|[{;\s])(--[\w-]+)\s*:/gu;
const REGISTRO = /@property\s+(--[\w-]+)/gu;
const PUESTA = /\bsetProperty\(\s*['"`](--[\w-]+)['"`]/gu;
const FILA = /\bpropiedad:\s*['"`](--[\w-]+)['"`]/gu;

function archivos(carpeta: string, extension: RegExp): string[] {
  return readdirSync(join(RAIZ, carpeta), { recursive: true, withFileTypes: true })
    .filter((entrada) => entrada.isFile() && extension.test(entrada.name))
    .map((entrada) => relative(RAIZ, join(entrada.parentPath, entrada.name)).split('\\').join('/'));
}

function nombres(texto: string, patron: RegExp): string[] {
  return [...texto.matchAll(patron)].flatMap(([, nombre]) => (nombre === undefined ? [] : [nombre]));
}

function definidasEnHoja(css: string): string[] {
  return [...nombres(css, DEFINICION), ...nombres(css, REGISTRO)];
}

function puestasPorGuion(codigo: string): string[] {
  return [...nombres(codigo, PUESTA), ...nombres(codigo, FILA)];
}

function usosSinValor(css: string, conValor: ReadonlySet<string>): string[] {
  return [...css.matchAll(USO)].flatMap((coincidencia) => {
    const nombre = coincidencia[1] ?? '';
    if (conValor.has(nombre)) {
      return [];
    }
    const linea = css.slice(0, coincidencia.index).split('\n').length;
    return [`línea ${linea}: ${nombre}`];
  });
}

test('la guardia distingue usos, definiciones de hoja y valores puestos por un guion', () => {
  const css = ':root{--a:1px}\n.b{--c: 2px; width:var(--a)}\n.d{height:var( --c, 3px );margin:var(--e)}';
  assert.deepEqual(definidasEnHoja(css), ['--a', '--c']);
  assert.deepEqual(definidasEnHoja('@property --f { syntax: "<length>"; inherits: true; initial-value: 0px; }'), [
    '--f',
  ]);
  assert.deepEqual(usosSinValor(css, new Set(definidasEnHoja(css))), ['línea 3: --e']);
  assert.deepEqual(
    puestasPorGuion("el.style.setProperty('--g', '1');\nconst T = [{ atributo: 'data-x', propiedad: '--h' }];"),
    ['--g', '--h'],
  );
  assert.deepEqual(definidasEnHoja('.a--b:hover{content:"--x: y"}'), []);
});

test('toda propiedad personalizada que usa una hoja de la web tiene valor en una hoja o en un guion', () => {
  const hojas = archivos(HOJAS, /\.css$/u).map((ruta) => ({ ruta, css: readFileSync(join(RAIZ, ruta), 'utf8') }));
  const guiones = GUIONES.flatMap((carpeta) => archivos(carpeta, /\.(?:js|mjs|ts)$/u));
  assert.ok(guiones.includes(TABLA_DE_MEDIDAS), `${TABLA_DE_MEDIDAS} existe y se revisa`);
  const conValor = new Set([
    ...hojas.flatMap(({ css }) => definidasEnHoja(css)),
    ...guiones.flatMap((ruta) => puestasPorGuion(readFileSync(join(RAIZ, ruta), 'utf8'))),
  ]);
  const sinValor = hojas.flatMap(({ ruta, css }) => usosSinValor(css, conValor).map((uso) => `${ruta}, ${uso}`));
  assert.deepEqual(sinValor, []);
});
