import { readFileSync } from 'node:fs';
import { esFormaDe, esNumero, esRegistroDe, esTexto } from '../../src/comun/json.ts';

export const DIRECTORIO_VIDEOS_HD = 'videos/hd/';
const SHA256 = /^[\da-f]{64}$/;
const esCatalogo = esRegistroDe(esFormaDe({ key: esTexto, bytes: esNumero, sha256: esTexto }));

export function rutasDeLosMedios(catalogo: unknown): ReadonlySet<string> {
  if (!esCatalogo(catalogo)) {
    throw new Error('El catálogo de vídeos HD no tiene el esquema esperado');
  }
  const rutas = new Set<string>();
  for (const [ruta, medio] of Object.entries(catalogo)) {
    if (
      !SHA256.test(medio.sha256) ||
      !Number.isSafeInteger(medio.bytes) ||
      medio.bytes <= 0 ||
      ruta !== `/${DIRECTORIO_VIDEOS_HD}${medio.sha256}.mp4` ||
      medio.key !== `presentacion/${medio.sha256}.mp4`
    ) {
      throw new Error(`El catálogo de vídeos HD contiene una entrada inválida: ${ruta}`);
    }
    rutas.add(ruta);
  }
  return rutas;
}

const catalogo: unknown = JSON.parse(
  readFileSync(new URL('../../servicios/videos/medios.json', import.meta.url), 'utf8'),
);
export const RUTAS_VIDEOS_HD = rutasDeLosMedios(catalogo);

const PRESENTACION_HD = Object.freeze({
  es: 'videos/hd/17f0181ff5143c0d6640af445e95df56655fd96f07c954dca06df9645f2e3826.mp4',
  ca: 'videos/hd/0871fb8a2efbc7a7266ebc665b40a4bb3aba924b49aeb92600f5b002555a120d.mp4',
});

export function portadaConVideosHD(plantilla: string): string {
  let html = plantilla;
  for (const idioma of ['es', 'ca'] as const) {
    const local = `"videos/faro-presentacion-${idioma}.mp4"`;
    const ruta = PRESENTACION_HD[idioma];
    if (html.split(local).length !== 2 || !RUTAS_VIDEOS_HD.has(`/${ruta}`)) {
      throw new Error(`Falta el vídeo de presentación en ${idioma}`);
    }
    html = html.replace(local, `"${ruta}"`);
  }
  return html;
}
