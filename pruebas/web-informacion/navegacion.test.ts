import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { aperturas, etiquetasDe, sinComentariosHtml } from '../../herramientas/web/etiquetas.ts';
import ca from '../../web/idiomas/ca.js';
import es from '../../web/idiomas/es.js';
import { conRutasRelativas } from '../ayudas/paginas-con-rutas-absolutas.ts';

const WEB = new URL('../../web/', import.meta.url);
const leer = (archivo: string) => conRutasRelativas(archivo, readFileSync(new URL(archivo, WEB), 'utf8'));
const PAGINAS = readdirSync(WEB).filter((archivo) => archivo.endsWith('.html'));
const etiquetas = (html: string) => aperturas(etiquetasDe(sinComentariosHtml(html)));

test('el menú empieza por Inicio y el diagnóstico queda en administración', () => {
  for (const pagina of PAGINAS) {
    const html = leer(pagina);
    const menu = /<nav id="menu"[^>]*>[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';
    assert.match(
      menu,
      /^<nav id="menu"[^>]*aria-label="Menú principal"[^>]*data-texto-aria-label="comun\.menu\.nombre"/,
      pagina,
    );
    assert.doesNotMatch(menu, /aria-labelledby|menu-titulo|comun\.menu\.titulo|doctor\.html|fix-doc/, pagina);
    assert.match(menu, /^<nav[^>]*>\s*<ul class="menu-lista">\s*<li\s*><a href="inicio\.html"/, pagina);
  }
  assert.doesNotMatch(leer('recorrido.html'), /doctor\.html|faro-por-dentro\.html/);
  assert.match(readFileSync(new URL('administracion/index.html', WEB), 'utf8'), /href="\/doctor\.html"/);
  for (const diccionario of [es, ca]) {
    assert.ok(!Object.hasOwn(diccionario, 'comun.menu.titulo') && !Object.hasOwn(diccionario, 'comun.seccion.fix-doc'));
    assert.ok(diccionario['comun.menu.nombre']);
  }
});

test('el menú sitúa Cursos y Acreditaciones tras Biblioteca y solo marca la página activa', () => {
  const orden = [
    'inicio.html',
    'entender-ia.html',
    'que-es-faro.html',
    'recorrido.html',
    'biblioteca.html',
    'cursos.html',
    'acreditaciones.html',
    'datos-globales.html',
  ];
  for (const pagina of PAGINAS) {
    const menu = /<nav id="menu"[^>]*>[\s\S]*?<\/nav>/.exec(leer(pagina))?.[0] ?? '';
    const enlaces = etiquetas(menu).filter(({ nombre }) => nombre === 'a');
    assert.deepEqual(
      enlaces.map(({ atributos }) => atributos.get('href')),
      orden,
      pagina,
    );
    for (const seccion of ['cursos', 'acreditaciones']) {
      const destino = `${seccion}.html`;
      const enlace = enlaces.find(({ atributos }) => atributos.get('href') === destino);
      assert.equal(enlace?.atributos.get('aria-current'), pagina === destino ? 'page' : undefined, pagina);
      assert.equal(
        etiquetas(menu).filter(({ atributos }) => atributos.get('data-texto') === `comun.seccion.${seccion}`).length,
        1,
        pagina,
      );
    }
  }
  assert.equal(es['comun.seccion.cursos'], 'Cursos');
  assert.equal(ca['comun.seccion.cursos'], 'Cursos');
  assert.equal(es['comun.seccion.acreditaciones'], 'Acreditaciones');
  assert.equal(ca['comun.seccion.acreditaciones'], 'Acreditacions');
});

test('el permiso retribuido de formación se explica solo en Cursos', () => {
  for (const pagina of PAGINAS) {
    const nodos = etiquetas(leer(pagina));
    const cantidad = pagina === 'cursos.html' ? 1 : 0;
    const controles = nodos.filter(({ atributos }) => atributos.get('aria-controls') === 'cursos-permiso');
    const dialogos = nodos.filter(({ atributos }) => atributos.get('id') === 'cursos-permiso');
    assert.equal(controles.length, cantidad, pagina);
    assert.equal(dialogos.length, cantidad, pagina);
    if (pagina === 'cursos.html') {
      assert.equal(controles[0]?.nombre, 'button');
      assert.equal(controles[0]?.atributos.get('aria-haspopup'), 'dialog');
      assert.equal(dialogos[0]?.nombre, 'dialog');
      assert.equal(dialogos[0]?.atributos.get('aria-labelledby'), 'cursos-permiso-titulo');
    }
  }
});

test('Inicio conserva sus accesos sin buscador y los informes enlazan a sus resultados', () => {
  const inicio = leer('inicio.html');
  assert.match(inicio, /<a class="historia historia-proceso" href="biblioteca\.html">/);
  assert.doesNotMatch(inicio, /<a class="historia[^"]*" href="que-es-faro\.html#como-funciona">/);
  assert.match(inicio, /<a class="historia historia-ia" href="entender-ia\.html">/);
  assert.match(inicio, /<a class="historia historia-faro" href="que-es-faro\.html">/);
  assert.match(inicio, /<a href="recorrido\.html"/);
  assert.match(leer('que-es-faro.html'), /id="como-funciona"/);
  assert.doesNotMatch(inicio, /buscador-(?:franja|boton|secciones)|id="buscador"/);
  assert.match(leer('faro-por-dentro.html'), /\sid="resultados"/);
  for (const pagina of ['informe-ejemplo.html', 'origen-datos.html']) {
    assert.ok(
      etiquetas(leer(pagina)).some(
        ({ nombre, atributos }) =>
          nombre === 'a' &&
          atributos.get('href') === 'faro-por-dentro.html#resultados' &&
          atributos.get('data-texto') === 'que-es-faro.enlace.informe',
      ),
      pagina,
    );
    assert.doesNotMatch(leer(pagina), /que-es-faro\.html#(?:estado|resultados)|como-funciona\.estado/);
  }
});
