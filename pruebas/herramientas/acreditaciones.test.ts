import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { generarAcreditaciones } from '../../scripts/acreditaciones/generar.mjs';

const huella = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest();
const fecha = '2025-01-02';
const boe = 'https://www.boe.es/';
const nombre = { es: 'Muestra', ca: 'Mostra' };
const tramite = { ca: 'https://tramits.gencat.cat/' };
const agencia = { ca: 'https://fp.gencat.cat/' };
const oficio = { titulo: 'Oficio', isco08: '9999', competencias: [], alternativos: ['Otro', 'Otro'] };
const ficha = { nombre, nivel: 1, horas: 2, familia: 'PRU', boe, unidades: [{ nombre, horas: 2 }] };

function paquete(t: TestContext, revision = 'R-a000001') {
  const ruta = mkdtempSync(join(tmpdir(), 'acreditaciones-'));
  t.after(() => rmSync(ruta, { recursive: true, force: true }));
  const acreditacion = {
    fecha_boe: fecha,
    punto_de_informacion: { telefono: '123', url: 'https://www.cornella.cat/', comprobado: fecha },
    enlaces: { tramite, expedicion: tramite, agencia, orientacion: agencia },
    certificados: { PRUE0001: ficha, PRUE0002: { ...ficha, horas: 1 }, PRUE0003: ficha, PRUE0004: ficha },
    no_disponibles: ['PRUE0003'],
    relaciones: {
      ocupaciones: {
        '9999.1': [
          ['PRUE0001', 'ocupacion'],
          ['PRUE0002', 'grupo'],
          ['PRUE0003', 'ocupacion'],
        ],
      },
      grupos: { '9999': ['PRUE0004'] },
    },
    revision: { ids: { '9999.1': { PRUE0001: revision, PRUE0002: 'R-b000002', PRUE0003: 'R-c000003' } } },
  };
  const archivos = {
    'acreditacion.json': acreditacion,
    'esco.json': { ocupaciones: { '9999.1': oficio, '9999.2': oficio }, competencias: [] },
    'clasificaciones.json': { isco08_es: {}, cno11: {}, isco08_a_cno11: {} },
    'catalan.json': { ocupaciones: { '9999.1': 'Ofici', '9999.2': 'Segon' }, grupos: {}, grupos_cno11: {}, tareas: {} },
    'correspondencia-eures.json': { ocupaciones: {} },
    'oit.json': { tareas: {} },
    'textos.json': { tareas: {} },
    'ocupados.json': { cataluna_cno2: {}, cataluna_cno3: {} },
    'derechos.json': { citas: [{ id: 'estatuto-23-3', enlace: boe }] },
    'nombres.json': {
      nombres: ['Muestra de prueba'],
      apellidos: [],
      tambien_oficio: [],
      oficios: [],
      palabras_corrientes: [],
    },
  };
  const manifiesto = Object.entries(archivos).map(([archivo, valor]) => {
    const texto = JSON.stringify(valor);
    writeFileSync(join(ruta, archivo), texto);
    return [archivo, { sha256: huella(texto).toString('hex') }];
  });
  writeFileSync(join(ruta, 'manifiesto.json'), JSON.stringify(Object.fromEntries(manifiesto)));
  return ruta;
}

function recurso(mapa: Map<string, Uint8Array>, clave: string) {
  const bytes = mapa.get(clave);
  assert.ok(bytes, clave);
  return Buffer.from(bytes);
}

test('Acreditaciones conserva las fichas disponibles y solo indexa vínculos expresos revisados', async (t) => {
  const mapa = await generarAcreditaciones(paquete(t));
  const { datos, alias } = JSON.parse(recurso(mapa, 'acred/catalogo.json').toString());
  assert.equal(datos.comprobado, fecha);
  assert.deepEqual(alias, { '9999.1': ['Otro'] });
  assert.deepEqual(datos.ocupaciones, { '9999.1': ['Oficio', 'Ofici'] });
  const unidades = [['Muestra', 'Mostra']];
  assert.deepEqual(datos.certificados, [
    ['PRUE0001', 'Muestra', 'Mostra', 1, 2, 'PRU', boe, ['9999.1'], [], unidades],
    ['PRUE0002', 'Muestra', 'Mostra', 1, null, 'PRU', boe, [], ['9999.1'], unidades],
    ['PRUE0004', 'Muestra', 'Mostra', 1, 2, 'PRU', boe, [], [], unidades],
  ]);
  const longitud = 16;
  const binario = recurso(mapa, [...mapa.keys()].find((k) => k.endsWith('.bin')) ?? '');
  const hilo = recurso(mapa, [...mapa.keys()].find((k) => k.startsWith('motor-oficios/motor-')) ?? '');
  const entrada = recurso(mapa, 'motor-oficios/buscar.js');
  const corta = (x: Uint8Array) => huella(x).toString('hex').slice(0, longitud);
  const ruta = `../../motor-oficios/motor-${corta(hilo)}.js`;
  assert.ok(entrada.includes(ruta));
  const base = 'https://faro.invalid/scripts/acreditaciones/buscar.js';
  assert.ok(mapa.has(new URL(ruta, base).pathname.slice(1)));
  assert.ok(hilo.includes(`./ocupaciones-${corta(binario)}.bin`));
  assert.ok(hilo.includes(`sha256-${huella(binario).toString('base64')}`));
  assert.ok(gunzipSync(binario).includes('Muestra de prueba'));
});

test('Acreditaciones rechaza paquetes alterados y enlaces a oficios sin revisar', async (t) => {
  const ruta = paquete(t);
  writeFileSync(join(ruta, 'derechos.json'), '{}');
  await assert.rejects(generarAcreditaciones(ruta), /Huella incorrecta en derechos\.json/u);
  await assert.rejects(generarAcreditaciones(paquete(t, '')), /la revisión de 9999\.1 y PRUE0001/u);
  await assert.rejects(generarAcreditaciones('datos'), /la ruta absoluta/u);
});
