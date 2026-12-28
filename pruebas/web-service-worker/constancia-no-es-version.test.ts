import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comprobarTodo } from '../../web/scripts/doctor/comprobaciones.js';
import { servicioPublicado } from '../ayudas/web-construida.ts';

const BASE = 'https://faroapp.org/';
const PUBLICADA = 'aaaaaaaaaaaaaaaa';
const FUENTE = servicioPublicado();

function copiaDelEstado(base: string): string {
  const plantilla = /^var COPIA_DEL_ESTADO = `([^`]+)`;$/mu.exec(FUENTE)?.[1];
  assert.ok(plantilla, 'El service worker declara COPIA_DEL_ESTADO');
  return plantilla.replace(/\$\{BASE\.href\}/u, base);
}

function entorno(copias: string[]) {
  return {
    fetch: async (direccion: string) =>
      direccion === '/api/salud'
        ? new Response(JSON.stringify({ estado: 'ok', version: '1.0.0', interruptores: {}, soporte: 'a@b.example' }))
        : new Response(`var VERSION = "${PUBLICADA}";\n`),
    caches: { keys: async () => [`faro:${BASE}:${PUBLICADA}`, ...copias] },
    location: { href: `${BASE}doctor.html` },
    enLinea: true,
    idiomaNavegador: 'es',
    controlada: true,
    estimarEspacio: async () => null,
    funciones: Object.fromEntries(
      ['fetch', 'AbortController', 'TextEncoder', 'URL', 'Intl', 'serviceWorker', 'caches', 'localStorage'].map(
        (nombre) => [nombre, true],
      ),
    ),
  };
}

test('la copia de estado no es una versión instalada para «Comprobación»', async () => {
  const sin = (await comprobarTodo(entorno([]), 'es')).resultados.find(({ id }) => id === 'copia');
  const con = (await comprobarTodo(entorno([copiaDelEstado(BASE)]), 'es')).resultados.find(({ id }) => id === 'copia');
  assert.equal(sin?.caso, 'al-dia');
  assert.deepEqual(con, sin, 'con la constancia, la copia sigue al día y con los mismos datos');
});
