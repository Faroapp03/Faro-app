import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fechaIso, partesEnZona, ZONA_BARCELONA } from '../../src/comun/fechas.js';
import { esObjeto } from '../../src/comun/json.ts';
import { esDiaReal } from '../../src/comun/tiempo.ts';
import {
  ARCHIVO_DE_CADA_PARTE,
  ARCHIVOS_EXTRA_DEL_PAQUETE,
  MANIFIESTO,
} from '../../src/plataforma/archivos-del-paquete.ts';

const CARPETA = new URL('../../datos/', import.meta.url);
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const TABLA_PRIVADA_DE_LA_CAMBRA = 'cambra.json';

test('el paquete oficial solo contiene sus datos declarados y cada archivo conserva su huella', () => {
  const esperados = [
    ...Object.values(ARCHIVO_DE_CADA_PARTE),
    ...Object.values(ARCHIVOS_EXTRA_DEL_PAQUETE),
    'nombres.json',
    'derechos.json',
  ].sort();
  const manifiesto: unknown = JSON.parse(UTF8.decode(readFileSync(new URL(MANIFIESTO, CARPETA))));
  assert.ok(esObjeto(manifiesto));
  assert.deepEqual(Object.keys(manifiesto).sort(), esperados);
  assert.deepEqual(
    readdirSync(CARPETA)
      .filter((nombre) => nombre !== TABLA_PRIVADA_DE_LA_CAMBRA)
      .sort(),
    [
      ...esperados,
      MANIFIESTO,
      'README.md',
      'globales',
      'lecturas.json',
      'observaciones-lecturas.json',
      'vectores-movil',
      'fuentes',
    ].sort(),
  );
  assert.deepEqual(readdirSync(new URL('globales/', CARPETA)), ['datos-globales.json']);
  for (const archivo of esperados) {
    const entrada: unknown = manifiesto[archivo];
    assert.ok(esObjeto(entrada), archivo);
    const bytes = readFileSync(new URL(archivo, CARPETA));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), entrada.sha256, archivo);
    assert.doesNotThrow(() => JSON.parse(UTF8.decode(bytes)), archivo);
  }
});

test('la copia de cada fuente de cursos tiene un día válido y no es posterior al día civil de Madrid', () => {
  const leer = (archivo: string): Record<string, unknown> => {
    const dato: unknown = JSON.parse(UTF8.decode(readFileSync(new URL(archivo, CARPETA))));
    assert.ok(esObjeto(dato), archivo);
    return dato;
  };
  const copias: [string, unknown][] = [
    ['formacion.json fecha_cursos', leer('formacion.json').fecha_cursos],
    ['consorci.json fecha_copia', leer('consorci.json').fecha_copia],
    ['fundae.json consulta', leer('fundae.json').consulta],
    ['citilab.json copia', leer('citilab.json').copia],
  ];
  const hoyEnMadrid = fechaIso(partesEnZona(Date.now(), ZONA_BARCELONA));
  for (const [fuente, dia] of copias) {
    assert.ok(esDiaReal(dia), `${fuente}: ${String(dia)} no es un día real`);
    assert.ok(dia <= hoyEnMadrid, `${fuente}: ${dia} es posterior a hoy (${hoyEnMadrid})`);
  }
});
