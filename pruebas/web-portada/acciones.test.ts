import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { sinComentariosHtml } from '../../herramientas/web/etiquetas.ts';
import { rutaFueraDeLaCopia } from '../../src/plataforma/politica-cache-web.ts';
import ca from '../../web/idiomas/ca.js';
import es from '../../web/idiomas/es.js';
import { seccionDeLaRuta } from '../../web/scripts/secciones-contrato.js';

const WEB = new URL('../../web/', import.meta.url);
const ESTILOS = new URL('estilos/', WEB);
const INICIO = sinComentariosHtml(readFileSync(new URL('inicio.html', WEB), 'utf8'));
const HOJAS = readdirSync(ESTILOS, { recursive: true, encoding: 'utf8' }).filter((ruta) => ruta.endsWith('.css'));
const css = (hoja: string) => readFileSync(new URL(hoja, ESTILOS), 'utf8');
const APERTURA = /<section[^>]*class="apertura"[\s\S]*?<\/section>/.exec(INICIO)?.[0] ?? '';
const CLAVES_APERTURA = [...APERTURA.matchAll(/\sdata-texto(?:-[a-z-]+)?="([^"]+)"/g)].map(([, clave = '']) => clave);

test('la apertura lleva la marca, la entradilla y, por este orden, «Empezar» y el enlace al vídeo', () => {
  assert.ok(APERTURA, 'la portada');
  assert.match(APERTURA, /<h1 id="apertura-titulo" class="apertura-marca"/);
  assert.match(APERTURA, /<p class="apertura-entradilla" data-texto="inicio\.portada\.intro"/);
  const enlaces = [...APERTURA.matchAll(/<a\s+class="([^"]+)"\s+href="([^"]+)"/g)].map(([, clase, href]) => [
    clase,
    href,
  ]);
  assert.deepEqual(
    enlaces.map(([clase]) => clase),
    ['boton-empezar', 'apertura-video'],
  );
  assert.equal(enlaces[0]?.[1], 'recorrido.html');
  const hrefVideo = enlaces[1]?.[1] ?? '';
  assert.equal(hrefVideo, 'videos/faro-presentacion-es.mp4');
  assert.ok(statSync(new URL(hrefVideo, WEB)).isFile());
  assert.match(
    APERTURA,
    /<a class="boton-empezar" href="recorrido\.html"\s*><span data-texto="comun\.seccion\.empezar">/,
  );
  assert.ok(!APERTURA.includes('<button'), 'los dos son enlaces: se abren, se copian y funcionan sin JavaScript');
});

test('los textos de la apertura existen en los dos idiomas, distintos, sin duraciones ni promesas de resultado', () => {
  for (const clave of ['inicio.portada.intro', 'comun.seccion.empezar', 'inicio.portada.video']) {
    assert.ok(CLAVES_APERTURA.includes(clave), clave);
  }
  for (const clave of CLAVES_APERTURA) {
    const castellano = (es as Record<string, string>)[clave];
    const catalan = (ca as Record<string, string>)[clave];
    assert.ok(castellano && catalan, clave);
    assert.notEqual(castellano, catalan, clave);
    for (const texto of [castellano, catalan]) {
      assert.doesNotMatch(texto, /\d\s*(min|hora|segund)/iu, `${clave}: sin duración`);
      assert.doesNotMatch(texto, /empleabilidad|ocupabilitat|garantiza|garanteix|prototip|demo|beta/iu, clave);
    }
  }
});

test('«Empezar» es de la sección del recorrido y secciones.js oculta su grupo entero', () => {
  assert.equal(seccionDeLaRuta('/recorrido.html'), 'recorrido');
  assert.match(APERTURA, /<div class="apertura-acciones"\s*><a class="boton-empezar"/);
  assert.match(readFileSync(new URL('scripts/secciones.js', WEB), 'utf8'), /\.historia, \.apertura-acciones, /);
  assert.ok(!css('portada-apertura.css').includes(':has('));
});

test('el texto empieza arriba en móvil y el enlace del vídeo conserva su columna y su nombre accesible', () => {
  const adaptaciones = css('portada-adaptaciones.css');
  const movil = adaptaciones.slice(adaptaciones.indexOf('@media (max-width: 700px)'));
  assert.match(movil, /\.apertura-cuerpo \{[^}]*justify-content: flex-start/);
  assert.match(
    css('portada-apertura.css'),
    /\.apertura-acciones \{[^}]*grid-template-columns: max-content minmax\(0, 1fr\)/,
  );
  assert.match(movil, /\.video-etiqueta-completa \{\s*display: none/);
  assert.match(movil, /\.video-etiqueta-breve \{\s*display: inline/);
  assert.match(APERTURA, /data-texto-aria-label="inicio\.portada\.video"/);
  assert.match(APERTURA, /class="video-etiqueta-breve" data-texto="inicio\.portada\.video-breve"/);
  assert.equal(es['inicio.portada.video-breve'], 'Ver vídeo');
  assert.equal(ca['inicio.portada.video-breve'], 'Veure el vídeo');
});

test('ninguna hoja define estilos para botones de apertura sin uso', () => {
  const ausentes = ['.apertura-principal', '.apertura-secundaria', '.apertura-instalar'];
  for (const hoja of HOJAS) {
    for (const ausente of ausentes) {
      assert.ok(!css(hoja).includes(ausente), `${hoja}: ${ausente}`);
    }
  }
});

test('«Qué es Faro», «Empezar» e «Instalar Faro» están en el menú, las tarjetas de inicio y el pie', () => {
  const menu = /<nav id="menu"[^>]*>[\s\S]*?<\/nav>/.exec(INICIO)?.[0] ?? '';
  assert.match(menu, /<a href="que-es-faro\.html"/);
  assert.match(menu, /<a href="recorrido\.html"/);
  const tarjetas = [...INICIO.matchAll(/<a class="historia [^"]*" href="([^"]+)"/g)].map(([, href]) => href);
  assert.deepEqual(tarjetas, ['entender-ia.html', 'que-es-faro.html', 'biblioteca.html']);
  assert.match(INICIO, /<a class="pie-instalar" href="instalar\.html" data-texto="comun\.pie\.instalar">/);
});

test('la portada no tiene «Explorar Faro» ni sitio para un botón de instalar: ni enlace, ni clave, ni estilos', () => {
  assert.ok(!INICIO.includes('href="#explorar"'));
  assert.ok(!INICIO.includes('data-instalar-aqui'));
  assert.ok(!Object.hasOwn(es, 'inicio.portada.explorar'));
  assert.ok(!Object.hasOwn(ca, 'inicio.portada.explorar'));
  for (const hoja of HOJAS) {
    for (const ausente of ['.apertura-explorar', '.apertura-empezar', '.instalacion-boton', '.instalacion-dialogo']) {
      assert.ok(!css(hoja).includes(ausente), `${hoja}: ${ausente}`);
    }
  }
});

const LIMITE_DE_ARCHIVO = 26_214_400;
const TAMANO_DE_CAJA = 4;
const CABECERA_DE_CAJA = 8;

test('el vídeo de presentación está en los dos idiomas, con subtítulos, bajo el límite y fuera de la copia', () => {
  for (const idioma of ['es', 'ca']) {
    const video = new URL(`videos/faro-presentacion-${idioma}.mp4`, WEB);
    const tamano = statSync(video).size;
    assert.ok(tamano > 0 && tamano <= LIMITE_DE_ARCHIVO, `${idioma}: ${tamano} bytes`);
    const bytes = readFileSync(video);
    const tipoDeCaja = (posicion: number) =>
      bytes.toString('latin1', posicion + TAMANO_DE_CAJA, posicion + CABECERA_DE_CAJA);
    assert.equal(tipoDeCaja(0), 'ftyp', idioma);
    assert.equal(tipoDeCaja(bytes.readUInt32BE(0)), 'moov', `${idioma}: faststart`);
    const subtitulos = readFileSync(new URL(`videos/faro-presentacion-${idioma}.vtt`, WEB), 'utf8');
    assert.match(subtitulos, /^WEBVTT\n/, idioma);
    assert.ok(rutaFueraDeLaCopia(`videos/faro-presentacion-${idioma}.mp4`), `${idioma}: fuera de la copia`);
    assert.ok(rutaFueraDeLaCopia(`videos/faro-presentacion-${idioma}.vtt`), `${idioma}: fuera de la copia`);
  }
  assert.match(INICIO, /<dialog class="video-dialogo" id="video-presentacion" aria-labelledby="video-titulo">/);
  assert.match(
    INICIO,
    /<video class="video-reproductor" controls playsinline preload="none"\s*><track kind="captions"/,
  );
  assert.match(INICIO, /<script type="module" src="scripts\/inicio-video\.js"><\/script>/);
  for (const clave of ['inicio.video.titulo', 'inicio.video.cerrar']) {
    const castellano = (es as Record<string, string>)[clave];
    const catalan = (ca as Record<string, string>)[clave];
    assert.ok(castellano && catalan && castellano !== catalan, clave);
  }
});
