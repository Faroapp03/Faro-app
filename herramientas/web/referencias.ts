import { posix } from 'node:path';
import { PORTADA } from '../../src/plataforma/cabeceras-web.ts';
import { importacionesJs, sinComentariosJs } from './comentarios-js.ts';
import { aperturas, etiquetasDe, sinComentariosHtml } from './etiquetas.ts';
import { referenciasCss } from './referencias-css.ts';
import { ejecutablesDelModulo, recursosDelModulo } from './referencias-js-recursos.ts';
import { DIRECTORIO_VIDEOS_HD, RUTAS_VIDEOS_HD } from './rutas-medios.ts';

export { referenciasCss } from './referencias-css.ts';

import { leer, WEB } from './publicados.ts';

const CARPETAS_USADAS = /^(estilos|scripts|idiomas)\//;
const ATRIBUTOS_CON_DIRECCION = new Set(['href', 'xlink:href', 'src', 'poster', 'action']);
const CLAVES_CON_RUTA = new Set(['src', 'url', 'start_url']);
const ESQUEMA = '[a-z][a-z0-9+.-]*:';
export const OTRO_ORIGEN = new RegExp(`^\\s*(?:${ESQUEMA})?//`, 'i');
const ESQUEMA_O_DOBLE_BARRA = new RegExp(`^(?:${ESQUEMA}|//)`, 'i');
const ORIGEN_WEB = 'https://web.invalid';

function esExterna(referencia: string): boolean {
  return ESQUEMA_O_DOBLE_BARRA.test(referencia);
}

export function primerGrupo(texto: string, patron: RegExp): string[] {
  return [...texto.matchAll(patron)].map((coincidencia) => coincidencia[1] ?? '');
}

function candidatoSrcset(srcset: string, inicio: number): { ruta: string; siguiente: number } {
  let indice = inicio;
  while (indice < srcset.length && /[\s,]/.test(srcset[indice] ?? '')) {
    indice += 1;
  }
  const principio = indice;
  while (indice < srcset.length && !/\s/.test(srcset[indice] ?? '')) {
    indice += 1;
  }
  const ruta = srcset.slice(principio, indice).replace(/,+$/, '');
  if (srcset[indice - 1] !== ',') {
    while (indice < srcset.length && srcset[indice] !== ',') {
      indice += 1;
    }
    indice += 1;
  }
  return { ruta, siguiente: indice };
}
export function rutasDeSrcset(srcset: string): string[] {
  const rutas: string[] = [];
  let indice = 0;
  while (indice < srcset.length) {
    const candidato = candidatoSrcset(srcset, indice);
    if (candidato.ruta) {
      rutas.push(candidato.ruta);
    }
    indice = candidato.siguiente;
  }
  return rutas;
}

function destinoDeNavegacion(ruta: string): string {
  return ruta === '/' || ruta.startsWith('/#') ? PORTADA + ruta.slice(1) : ruta;
}

function direccionesDelAtributo(nombre: string, atributo: string, valor: string | null): string[] {
  if (valor === null) {
    return [];
  }
  if (atributo === 'srcset' || atributo === 'imagesrcset') {
    return rutasDeSrcset(valor);
  }
  if (nombre === 'a' && atributo === 'href') {
    return [destinoDeNavegacion(valor)];
  }
  if (nombre === 'object' && atributo === 'data') {
    return [valor];
  }
  return ATRIBUTOS_CON_DIRECCION.has(atributo) ? [valor] : [];
}

function referenciasMeta(nombre: string, atributos: Map<string, string | null>): string[] {
  if (nombre !== 'meta') {
    return [];
  }
  const contenido = atributos.get('content');
  if (!contenido) {
    return [];
  }
  const propiedad = (atributos.get('property') ?? atributos.get('name') ?? '').toLowerCase();
  if (['og:image', 'og:url', 'twitter:image'].includes(propiedad)) {
    return [contenido];
  }
  if ((atributos.get('http-equiv') ?? '').toLowerCase() !== 'refresh') {
    return [];
  }
  const destino = /(?:^|;)\s*url\s*=\s*(?:["']([^"']+)["']|([^;]+))/i.exec(contenido);
  return destino ? [(destino[1] ?? destino[2] ?? '').trim()] : [];
}

function referenciasHtml(html: string): string[] {
  const limpio = sinComentariosHtml(html);
  const atributos = aperturas(etiquetasDe(limpio)).flatMap(({ nombre, atributos }) => [
    ...[...atributos].flatMap(([atributo, valor]) =>
      atributo === 'style' && valor ? referenciasCss(valor) : direccionesDelAtributo(nombre, atributo, valor),
    ),
    ...referenciasMeta(nombre, atributos),
  ]);
  const sinGuiones = limpio.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  const hojas = [...sinGuiones.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)];
  return [...atributos, ...hojas.flatMap((hoja) => referenciasCss(hoja[1] ?? ''))];
}

function idsDe(html: string): Set<string> {
  const ids = new Set<string>();
  for (const { atributos } of aperturas(etiquetasDe(sinComentariosHtml(html)))) {
    const id = atributos.get('id');
    if (id) {
      ids.add(id);
    }
  }
  return ids;
}

export function dependenciasEjecutablesJs(js: string): string[] {
  const sinEl = sinComentariosJs(js);
  return [
    ...new Set([
      ...importacionesJs(js),
      ...ejecutablesDelModulo(js),
      ...primerGrupo(sinEl, /new\s+Worker\(\s*(?:urlDeGuion\(\s*)?new\s+URL\(\s*['"](\.[^'"]+)['"]/g),
    ]),
  ];
}

export function referenciasJs(js: string): string[] {
  return [...new Set([...dependenciasEjecutablesJs(js), ...recursosDelModulo(js)])];
}

function rutasDelManifiesto(valor: unknown, clave = ''): string[] {
  if (typeof valor === 'string') {
    if (clave === 'start_url') {
      return [destinoDeNavegacion(valor)];
    }
    return CLAVES_CON_RUTA.has(clave) ? [valor] : [];
  }
  if (Array.isArray(valor)) {
    return valor.flatMap((elemento) => rutasDelManifiesto(elemento));
  }
  if (valor && typeof valor === 'object') {
    return Object.entries(valor).flatMap(([hija, contenido]) => rutasDelManifiesto(contenido, hija));
  }
  return [];
}

function referenciasManifiesto(texto: string): string[] {
  const manifiesto: unknown = JSON.parse(texto);
  return rutasDelManifiesto(manifiesto);
}

function referenciasDe(archivo: string, texto: string): string[] {
  if (archivo.endsWith('.html')) {
    return referenciasHtml(texto);
  }
  if (archivo.endsWith('.css')) {
    return referenciasCss(texto);
  }
  if (archivo.endsWith('.webmanifest')) {
    return referenciasManifiesto(texto);
  }
  if (archivo.endsWith('.js')) {
    return referenciasJs(texto);
  }
  return [];
}

export function resolver(archivo: string, ruta: string): string {
  return posix.normalize(ruta.startsWith('/') ? ruta.slice(1) : posix.join(posix.dirname(archivo), ruta));
}

function importacionSinAlias(archivo: string, referencia: string): boolean {
  return archivo.endsWith('.js') && !referencia.startsWith('.') && !referencia.startsWith('/');
}

function decodificarRuta(ruta: string): string | undefined {
  try {
    return decodeURIComponent(ruta);
  } catch {
    return undefined;
  }
}

function comprobarFragmento(
  destino: string,
  fragmento: string,
  {
    archivo,
    referencia,
    idsPorPagina,
    web,
  }: { archivo: string; referencia: string; idsPorPagina: Map<string, Set<string>>; web: string },
): string[] {
  let ids = idsPorPagina.get(destino);
  if (!ids) {
    ids = idsDe(leer(destino, web));
    idsPorPagina.set(destino, ids);
  }
  return ids.has(fragmento) ? [] : [`${archivo}: «${referencia}» apunta a un id que no existe en ${destino}`];
}

function comprobarVideoHd(archivo: string, referencia: string, fragmento: string | undefined): string[] {
  const url = URL.parse(referencia, `${ORIGEN_WEB}/${archivo}`);
  return fragmento === undefined && url?.origin === ORIGEN_WEB && RUTAS_VIDEOS_HD.has(url.pathname)
    ? []
    : [`${archivo}: «${referencia}» no es una ruta exacta del catálogo de vídeos HD`];
}

function comprobarReferencia(
  archivo: string,
  referencia: string,
  publicados: ReadonlySet<string>,
  { idsPorPagina, web }: { idsPorPagina: Map<string, Set<string>>; web: string },
): string[] {
  if (!referencia || esExterna(referencia)) {
    return [];
  }
  if (importacionSinAlias(archivo, referencia)) {
    return [`${archivo}: «${referencia}» no es una importación relativa; el mapa generado no declara aliases`];
  }
  if (referencia.includes('?')) {
    return [`${archivo}: «${referencia}» lleva una consulta; la caché se renueva con la VERSION del service worker`];
  }
  const [ruta = '', fragmento] = referencia.split('#');
  const rutaDecodificada = decodificarRuta(ruta);
  if (rutaDecodificada === undefined) {
    return [`${archivo}: «${referencia}» contiene una codificación inválida`];
  }
  const destino = ruta ? resolver(archivo, rutaDecodificada) : archivo;
  if (destino.startsWith(DIRECTORIO_VIDEOS_HD)) {
    return comprobarVideoHd(archivo, referencia, fragmento);
  }
  if (!publicados.has(destino)) {
    return [`${archivo}: «${referencia}» no existe entre los archivos publicados`];
  }
  if (fragmento && destino.endsWith('.html')) {
    return comprobarFragmento(destino, fragmento, { archivo, referencia, idsPorPagina, web });
  }
  return [];
}

export function comprobarReferencias(publicados: readonly string[], web: string = WEB): string[] {
  const conjunto = new Set(publicados);
  const idsPorPagina = new Map<string, Set<string>>();
  const conReferencias = publicados.filter((archivo) => /\.(html|css|js|webmanifest)$/.test(archivo));
  return conReferencias.flatMap((archivo) => {
    const texto = leer(archivo, web);
    if (
      archivo.endsWith('.html') &&
      aperturas(etiquetasDe(sinComentariosHtml(texto)), 'base').some(({ atributos }) => atributos.has('href'))
    ) {
      return [`${archivo}: base no admitida para comprobar referencias`];
    }
    return referenciasDe(archivo, texto).flatMap((referencia) =>
      comprobarReferencia(archivo, referencia, conjunto, { idsPorPagina, web }),
    );
  });
}

export function comprobarUso(publicados: readonly string[], web: string = WEB): string[] {
  const usados = new Set<string>();
  for (const archivo of publicados.filter((publicado) => /\.(html|css|js)$/.test(publicado))) {
    const locales = referenciasDe(archivo, leer(archivo, web)).filter((referencia) => !esExterna(referencia));
    for (const referencia of locales) {
      usados.add(resolver(archivo, referencia.split('#')[0] ?? ''));
    }
  }
  return publicados
    .filter((archivo) => CARPETAS_USADAS.test(archivo) && !usados.has(archivo))
    .map((archivo) => `${archivo}: ninguna página, hoja ni script lo usa`);
}
