import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generarAcreditaciones } from '../../scripts/acreditaciones/generar.mjs';

import { RECURSO_DE_OFICIOS } from './publicados.ts';

const MARCA = '<template data-catalogo-acreditaciones></template>';

export async function prepararAcreditaciones(web: string, paquete: string) {
  const archivos = await generarAcreditaciones(paquete);
  const pagina = join(web, 'acreditaciones.html');
  const html = readFileSync(pagina, 'utf8');
  const catalogo = archivos.get('acred/catalogo.json');
  const buscador = archivos.get('motor-oficios/buscar.js');
  if (!catalogo || !buscador || !html.includes(MARCA)) {
    throw new Error('Falta el catálogo de acreditaciones o su buscador');
  }
  const datos = new TextDecoder('utf-8', { fatal: true })
    .decode(catalogo)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
  writeFileSync(
    pagina,
    html.replace(MARCA, () => `<template data-catalogo-acreditaciones>${datos}</template>`),
  );
  writeFileSync(join(web, 'scripts/acreditaciones/buscar.js'), buscador);
  archivos.delete('acred/catalogo.json');
  archivos.delete('motor-oficios/buscar.js');
  for (const ruta of archivos.keys()) {
    if (!RECURSO_DE_OFICIOS.test(ruta)) {
      throw new Error('Recurso de acreditaciones inesperado');
    }
  }
  return archivos;
}
