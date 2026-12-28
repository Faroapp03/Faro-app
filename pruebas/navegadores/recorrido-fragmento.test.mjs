import { test } from 'node:test';
import { EXTENSIONES } from '../../src/plataforma/extensiones.ts';
import { probarFragmentoEnNavegadores } from './fragmento-acceso.mjs';

const REAL = { variante: 'real', ruta: '/recorrido.html' };

test('el fragmento QR sobrevive al acceso del recorrido real en los tres navegadores', async (t) => {
  await probarFragmentoEnNavegadores(
    [{ ...REAL, modo: 'real' }, ...EXTENSIONES.map(({ id }) => ({ ...REAL, modo: id }))],
    t,
  );
});
