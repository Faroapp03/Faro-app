import { createHash } from 'node:crypto';
import { TEXTOS_INSTALACION as INSTALACION_CA } from '../../../web/idiomas/ca/instalacion.js';
import { TEXTOS_SECCIONES as SECCIONES_CA } from '../../../web/idiomas/ca/secciones.js';
import { TEXTOS_INSTALACION as INSTALACION_ES } from '../../../web/idiomas/es/instalacion.js';
import { TEXTOS_SECCIONES as SECCIONES_ES } from '../../../web/idiomas/es/secciones.js';
import { textoPoliticaCache } from '../politica-cache.ts';

export const MODULO_DE_LA_POLITICA = 'politica.js';

export const EXPORTACIONES_DE_LA_POLITICA = Object.freeze([
  'claveDeCopia',
  'consultarAutoridadSecciones',
  'esDeLaWeb',
  'esNavegacionRecorrido',
  'paginaDeLaRuta',
  'rutaEsEntradaRecorrido',
  'rutaFueraDeLaCopia',
  'seccionDeLaRuta',
]);

export const EXPORTACIONES_DE_LAS_PAGINAS = Object.freeze(['CSP_DE_LAS_PAGINAS', 'PAGINAS_DEL_SERVICIO']);

const DICCIONARIOS = Object.freeze({
  es: { ...INSTALACION_ES, ...SECCIONES_ES },
  ca: { ...INSTALACION_CA, ...SECCIONES_CA },
});

export const ESTADOS_DEL_SERVICIO = Object.freeze({
  'sin-conexion': 'sin-conexion.descripcion',
  'no-comprobada': 'servicio.no-comprobada',
  retirada: 'servicio.retirada',
  'otra-version': 'servicio.otra-version',
  'acceso-sin-conexion': 'servicio.acceso-sin-conexion',
});

export type EstadoDelServicio = keyof typeof ESTADOS_DEL_SERVICIO;

export const CLAVES_COMUNES_DEL_SERVICIO = Object.freeze(['sin-conexion.titulo-principal', 'sin-conexion.volver']);

export const MARCADOR_DEL_INICIO = '{{inicio}}';

const ESTILO_DE_LAS_PAGINAS = [
  ':root{color-scheme:light;background:#f4f3f0;color:#17212a;font:1.125rem/1.5 system-ui,sans-serif}',
  'main{max-width:36rem;margin:0 auto;padding:3rem 1.25rem}',
  'section+section{margin-top:2.5rem;padding-top:2rem;border-top:1px solid currentColor}',
  'h1{font-size:1.5rem;line-height:1.25;margin:0 0 1rem}a{color:inherit}',
].join('');

export const CSP_DE_LAS_PAGINAS = [
  "default-src 'none'",
  'img-src data:',
  `style-src 'sha256-${createHash('sha256').update(ESTILO_DE_LAS_PAGINAS).digest('base64')}'`,
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function escapar(texto: string): string {
  return texto.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

function texto(idioma: keyof typeof DICCIONARIOS, clave: string): string {
  const valor = (DICCIONARIOS[idioma] as Record<string, unknown>)[clave];
  if (typeof valor !== 'string' || valor === '') {
    throw new Error(`Falta el texto «${clave}» en el diccionario ${idioma}`);
  }
  return escapar(valor);
}

function paginaDelEstado(clave: string): string {
  const parte = (idioma: keyof typeof DICCIONARIOS) =>
    [
      `<section lang="${idioma}">`,
      `<h1>${texto(idioma, 'sin-conexion.titulo-principal')}</h1>`,
      `<p>${texto(idioma, clave)}</p>`,
      `<p><a href="${MARCADOR_DEL_INICIO}">${texto(idioma, 'sin-conexion.volver')}</a></p>`,
      '</section>',
    ].join('');
  return [
    '<!doctype html><html lang="es"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<link rel="icon" href="data:,">',
    `<title>${texto('es', 'sin-conexion.titulo-principal')} · Faro</title>`,
    `<style>${ESTILO_DE_LAS_PAGINAS}</style></head>`,
    `<body><main>${parte('es')}${parte('ca')}</main></body></html>`,
  ].join('');
}

export function paginasDelServicio(): Readonly<Record<string, string>> {
  return Object.freeze(
    Object.fromEntries(Object.entries(ESTADOS_DEL_SERVICIO).map(([estado, clave]) => [estado, paginaDelEstado(clave)])),
  );
}

export function moduloDeLaPolitica(): string {
  const paginas = [
    `const CSP_DE_LAS_PAGINAS = ${JSON.stringify(CSP_DE_LAS_PAGINAS)};`,
    `const PAGINAS_DEL_SERVICIO = ${JSON.stringify(paginasDelServicio())};`,
    '',
  ].join('\n');
  const exportaciones = [...EXPORTACIONES_DE_LAS_PAGINAS, ...EXPORTACIONES_DE_LA_POLITICA];
  return `${textoPoliticaCache()}\n${paginas}export { ${exportaciones.join(', ')} };\n`;
}
