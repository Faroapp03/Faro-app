import '../web-recorrido-pasos/dom.ts';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { consultarFichas } from '../../src/catalogo-cursos/listado.ts';
import { proyectarListado } from '../../src/catalogo-cursos/proyeccion-listado.ts';
import { cargarDiccionario } from '../../web/idiomas/cargar.js';
import { TEXTOS_CATALOGO_CURSOS as textos } from '../../web/idiomas/es/catalogo-cursos.js';
import { crearTarjetaDeCurso } from '../../web/scripts/catalogo-cursos/pintar.js';
import { fijarIdioma } from '../../web/scripts/textos.js';
import { palabraDelTitulo } from './humo-busqueda.ts';

const MIN_LETRAS_ANTERIOR = 5;

await cargarDiccionario('es');
fijarIdioma('es');
const carpeta = fileURLToPath(new URL('../../web/datos/catalogo-cursos/', import.meta.url));
const archivo = readdirSync(carpeta).find((nombre) => nombre.endsWith('.json'));
assert.ok(archivo);
const catalogo = JSON.parse(readFileSync(`${carpeta}/${archivo}`, 'utf8'));
const original = proyectarListado(catalogo).ofertas[0];
assert.ok(original);

for (const temas of [[], ['ia'], ['digital'], ['no-indicado']] as const) {
  test(`el humo obtiene del título una palabra indexada con tema ${temas.join(',') || 'vacío'}`, () => {
    const oferta = { ...original, temas, titulo_programa: 'Aprender Python', proveedor: 'Escuela Técnica' };
    const tarjeta = crearTarjetaDeCurso(oferta);
    const banda = tarjeta.querySelector('.lecturas-ficha-banda-rotulo')?.textContent ?? '';
    const etiqueta = tarjeta.querySelector('.cursos-etiqueta--gratis')?.textContent ?? '';
    const titulo = tarjeta.querySelector('.cursos-titulo-publicado')?.textContent ?? '';
    assert.equal(titulo, oferta.titulo_programa);
    assert.equal(etiqueta, 'Gratuito');
    const anterior =
      [banda, etiqueta, oferta.proveedor, titulo]
        .join('\n')
        .split(/\s+/u)
        .find((p) => p.length >= MIN_LETRAS_ANTERIOR) ?? '';
    const nombresTemas = new Map(temas.map((tema) => [tema, textos[`catalogo.tema.${tema}`]]));
    const consultar = (texto: string) =>
      consultarFichas([oferta], { texto, idioma: '', modalidad: '' }, Date.now(), {
        idioma: 'es',
        nombresTemas,
      }).ofertas.length;
    if (!temas.length || temas[0] === 'ia') {
      assert.equal(anterior, 'Gratuito');
      assert.equal(consultar(anterior), 0);
    }
    assert.equal(palabraDelTitulo(titulo), 'Aprender');
    assert.equal(consultar(palabraDelTitulo(titulo)), 1);
    assert.equal(consultar('palabrainexistente'), 0);
  });
}

test('la selección rechaza títulos sin texto buscable', () => {
  assert.equal(palabraDelTitulo('IA y C++'), 'IA');
  assert.throws(() => palabraDelTitulo('—…'), /sin texto buscable|no contiene texto buscable/);
});
