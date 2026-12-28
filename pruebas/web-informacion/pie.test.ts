import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import ca from '../../web/idiomas/ca.js';
import es from '../../web/idiomas/es.js';
import { conRutasRelativas } from '../ayudas/paginas-con-rutas-absolutas.ts';

const WEB = new URL('../../web/', import.meta.url);
const leer = (archivo: string) => conRutasRelativas(archivo, readFileSync(new URL(archivo, WEB), 'utf8'));
const PAGINAS = readdirSync(WEB).filter((archivo) => archivo.endsWith('.html') && archivo !== 'acceso-api.html');
const PAGINAS_CON_PIE = 18;
const ENLACES = ['creditos.html', 'informacion-y-creditos.html#t-datos', 'accesibilidad.html', 'instalar.html'];
const CLAVES = ['comun.pie.creditos', 'comun.pie.datos', 'comun.pie.accesibilidad', 'comun.pie.instalar'];

test('cada página lleva los cuatro enlaces del pie en orden y el aviso de derechos debajo', () => {
  assert.ok(PAGINAS.length >= PAGINAS_CON_PIE, `${PAGINAS.length} páginas`);
  for (const pagina of PAGINAS) {
    const apertura = pagina === 'recorrido.html' ? /<footer class="pie" inert>/ : /<footer class="pie">/;
    const pie = new RegExp(`${apertura.source}[\\s\\S]*?<\\/footer>`).exec(leer(pagina))?.[0] ?? '';
    assert.ok(pie, `${pagina}: sin pie`);
    const nav = /<nav [^>]*data-texto-aria-label="comun\.pie\.nombre"[^>]*>([\s\S]*?)<\/nav/.exec(pie)?.[1] ?? '';
    const destinos = [...nav.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, href]) => href);
    assert.deepEqual(destinos, ENLACES, pagina);
    assert.deepEqual(
      [...nav.matchAll(/<a\b[\s\S]*?<\/a\s*>/g)].map(([enlace]) => /data-texto="([^"]+)"/.exec(enlace)?.[1]),
      CLAVES,
      `${pagina}: cada enlace con su texto traducible`,
    );
    assert.match(nav, /<a class="pie-instalar" href="instalar\.html"/, `${pagina}: Instalar Faro va en el pie`);
    assert.match(
      pie,
      /<\/nav\s*><p class="pie-derechos" data-texto="comun\.pie\.derechos">© 2026 Faro\. Todos los derechos reservados\.<\/p>/,
      pagina,
    );
    assert.doesNotMatch(pie, /comun\.pie\.lema|¿Algo no funciona\?/, pagina);
    const actuales = [...pie.matchAll(/href="([^"]+)" aria-current="page"/g)].map(([, href]) => href);
    const esperado = pagina === 'instalar.html' || pagina === 'accesibilidad.html' ? [pagina] : [];
    assert.deepEqual(actuales, esperado, `${pagina}: aria-current solo en su propio enlace`);
  }
});

test('el icono de accesibilidad es decorativo y el texto traducible queda fuera del SVG', () => {
  for (const pagina of PAGINAS) {
    const html = readFileSync(new URL(pagina, WEB), 'utf8');
    const href = pagina === 'no-existe.html' ? '/accesibilidad.html' : 'accesibilidad.html';
    const enlaces = [...html.matchAll(/<a class="pie-accesibilidad" href="([^"]+)"[^>]*>([\s\S]*?)<\/a\s*>/g)];
    assert.equal(enlaces.length, 1, pagina);
    assert.equal(enlaces[0]?.[1], href, pagina);
    const contenido = enlaces[0]?.[2] ?? '';
    assert.match(contenido, /<svg [^>]*aria-hidden="true" focusable="false"[^>]*>/, pagina);
    assert.match(contenido, /<\/svg\s*>\s*<span data-texto="comun\.pie\.accesibilidad">Accesibilidad<\/span>/, pagina);
  }
  assert.equal(es['comun.pie.accesibilidad'], 'Accesibilidad');
  assert.equal(ca['comun.pie.accesibilidad'], 'Accessibilitat');
});

test('los textos del pie existen en los dos idiomas y no hay clave de lema', () => {
  for (const diccionario of [es, ca]) {
    assert.equal(
      diccionario['comun.pie.derechos'],
      diccionario === es ? '© 2026 Faro. Todos los derechos reservados.' : '© 2026 Faro. Tots els drets reservats.',
    );
    for (const clave of [...CLAVES, 'comun.pie.nombre']) {
      assert.ok(diccionario[clave], clave);
    }
    assert.ok(!Object.hasOwn(diccionario, 'comun.pie.lema'));
  }
});
