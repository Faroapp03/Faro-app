import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { politicaSeccionesInicial, VERSION_SECCIONES_PUBLICAS } from '../../src/administracion/secciones-web.js';
import { lanzarConPlazo, recursosDelCaso } from './recursos-del-caso.mjs';

const WEB = new URL('../../web/', import.meta.url);
const ORIGEN = 'http://inicio.test';
const ANCHOS = { estrecho: 320, android: 360, compacto: 390, amplio: 430, limiteMovil: 700, escritorio: 1024 };
const MARGEN_SUPERIOR_MAXIMO = 58;
const MINIMO_TACTIL = 44;

async function servir(ruta) {
  const url = new URL(ruta.request().url());
  if (url.origin !== ORIGEN) {
    return ruta.abort();
  }
  if (url.pathname === '/secciones-v3.json') {
    return ruta.fulfill({
      json: {
        version: VERSION_SECCIONES_PUBLICAS,
        autoridad: '11111111-1111-4111-8111-111111111111',
        revision: 0,
        secciones: politicaSeccionesInicial(),
      },
    });
  }
  const archivo = fileURLToPath(new URL(`.${url.pathname}`, WEB));
  try {
    await access(archivo);
  } catch {
    return ruta.fulfill({ status: 404, body: '' });
  }
  return ruta.fulfill({ path: archivo });
}

async function comprobarAcciones(pagina, ancho, idioma) {
  await pagina.setViewportSize({ width: ancho, height: 800 });
  await pagina.evaluate(() => document.fonts.ready.then(() => undefined));
  const apertura = pagina.locator('.apertura');
  const [hero, titulo, empezar, video] = await Promise.all(
    [apertura, apertura.locator('h1'), apertura.locator('.boton-empezar'), apertura.locator('.apertura-video')].map(
      (elemento) => elemento.boundingBox(),
    ),
  );
  const caso = `${ancho}px, ${idioma}`;
  assert.ok(hero && titulo && empezar && video, caso);
  assert.ok(video.x >= empezar.x + empezar.width && video.x + video.width <= ancho, caso);
  assert.ok(Math.abs(empezar.y + empezar.height / 2 - (video.y + video.height / 2)) <= 1, caso);
  assert.ok(video.height >= MINIMO_TACTIL && empezar.height >= MINIMO_TACTIL, caso);
  if (ancho <= ANCHOS.limiteMovil) {
    assert.ok(titulo.y - hero.y <= MARGEN_SUPERIOR_MAXIMO, caso);
    assert.ok(await apertura.locator('.video-etiqueta-breve').isVisible(), caso);
  }
}

test('en Inicio el vídeo sigue a la derecha de Empezar con los textos de ambos idiomas', async (t) => {
  const recursos = recursosDelCaso(t);
  const navegador = await lanzarConPlazo(chromium, { headless: true }, t.name, { recursos });
  const pagina = await navegador.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  await pagina.route('**/*', servir);
  for (const [idioma, etiqueta] of [
    ['es', 'Ver vídeo de presentación'],
    ['ca', 'Veure el vídeo de presentació'],
  ]) {
    await pagina.goto(`${ORIGEN}/inicio.html?idioma=${idioma}`);
    await pagina.getByRole('link', { name: etiqueta, exact: true }).waitFor();
    for (const ancho of Object.values(ANCHOS)) {
      await comprobarAcciones(pagina, ancho, idioma);
    }
    const ruta = `/videos/faro-presentacion-${idioma}`;
    const abrir = pagina.locator('.apertura-video');
    const destino = await abrir.evaluate((enlace) => /** @type {HTMLAnchorElement} */ (enlace).href);
    assert.equal(destino, `${ORIGEN + ruta}.mp4`);
    const respuesta = pagina.waitForResponse(destino);
    await abrir.click();
    assert.ok((await respuesta).ok(), 'El MP4 de la portada existe en el ZIP');
    const video = pagina.locator('#video-presentacion[open] video');
    assert.equal(await video.evaluate((elemento) => /** @type {HTMLVideoElement} */ (elemento).src), destino);
    assert.equal(await video.locator('track').getAttribute('srclang'), idioma);
    assert.equal(await video.locator('track').getAttribute('src'), `${ruta.slice(1)}.vtt`);
    await pagina.keyboard.press('Escape');
    await pagina.locator('#video-presentacion').waitFor({ state: 'hidden' });
  }
});
