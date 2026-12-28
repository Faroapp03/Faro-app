import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cargarCatalogo, type PublicacionCatalogo } from '../../src/catalogo-cursos/carga.ts';
import { ofertasVigentes } from '../../src/catalogo-cursos/lectura.ts';

const [web, ahora] = process.argv.slice(2);
if (!web || !ahora) {
  throw new Error('Uso: leer-catalogo-publicado.ts <web> <ahora en ms>');
}
const modulo: { REFERENCIA: PublicacionCatalogo } = await import(
  pathToFileURL(join(web, 'scripts/catalogo-cursos/referencia.js')).href
);
const pedir = async (peticion: Request): Promise<Response> =>
  new Response(await readFile(fileURLToPath(peticion.url)), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
const catalogo = await cargarCatalogo(modulo.REFERENCIA, pathToFileURL(`${web}/`), pedir);
const ofertas = ofertasVigentes(catalogo, Number(ahora)).map((oferta) => ({
  url: oferta.url,
  titulo: oferta.titulo_programa,
  comprobadoEl: oferta.comprobado_el,
}));
process.stdout.write(JSON.stringify({ revision: modulo.REFERENCIA.revision, ofertas }));
