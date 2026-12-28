import { EXTENSIONES } from './extensiones.ts';

const RUTAS_OPERATIVAS = /^(?:api|mcp|a2a|oauth|avisos-del-navegador|cdn-cgi)(?:\/|$)/;
const METADATOS_DEL_SERVIDOR =
  /^(?:capacidades-panel\.json|secciones-v3\.json|configuracion\.json|secciones\.json|openapi\.json|llms\.txt|\.well-known\/(?:agent-card\.json|api-catalog|oauth-authorization-server|oauth-protected-resource))(?:\/|$)/;
const PAGINAS_DE_ACCESO = /^(?:acceso-web|activar-acceso\.html|administracion(?:\.html)?)(?:\/|$)/;
const RECURSOS_DE_ACCESO = /^(?:scripts|estilos)\/(?:activar-acceso|administracion)(?:\.(?:js|css)(?:\/|$)|\/|$)/;

const MODULOS_DE_INVITACION = /^scripts\/conectividad\/(?:invitacion|fragmento)\.js(?:\/|$)/;

const VIDEOS = /^videos(?:\/|$)/;

function carpetaDe(entrada: string): string {
  return entrada.slice(0, entrada.indexOf('/'));
}

function literal(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const RECORRIDOS = [...EXTENSIONES.map(({ entrada }) => literal(carpetaDe(entrada))), 'modo-recorrido\\.json'];
const RECORRIDOS_CON_AUTORIZACION = new RegExp(`^(?:${RECORRIDOS.join('|')})(?:\\/|$)`, 'i');

const ENTRADAS_DEL_RECORRIDO = [
  'recorrido',
  'recorrido.html',
  ...EXTENSIONES.flatMap(({ entrada }) => [carpetaDe(entrada), entrada.replace(/\.html$/, ''), entrada]),
].map((ruta) => ruta.toLowerCase());

export function rutaFueraDeLaCopia(ruta: string): boolean {
  let descodificada: string;
  try {
    descodificada = decodeURIComponent(ruta);
  } catch (error) {
    if (error instanceof URIError) {
      return true;
    }
    throw error;
  }
  if (descodificada.startsWith('/') || /(?:^|\/)\.{1,2}(?:\/|$)/.test(descodificada)) {
    return true;
  }
  return (
    RUTAS_OPERATIVAS.test(descodificada) ||
    METADATOS_DEL_SERVIDOR.test(descodificada) ||
    PAGINAS_DE_ACCESO.test(descodificada) ||
    RECURSOS_DE_ACCESO.test(descodificada) ||
    MODULOS_DE_INVITACION.test(descodificada) ||
    VIDEOS.test(descodificada) ||
    RECORRIDOS_CON_AUTORIZACION.test(descodificada)
  );
}

export function esDeLaWeb(peticion: Request, url: URL, base: URL): boolean {
  return (
    peticion.method === 'GET' &&
    url.origin === base.origin &&
    url.pathname.startsWith(base.pathname) &&
    !rutaFueraDeLaCopia(url.pathname.slice(base.pathname.length))
  );
}

export function rutaEsEntradaRecorrido(ruta: string): boolean {
  let decodificada: string;
  try {
    decodificada = decodeURIComponent(ruta).replaceAll('\\', '/').toLowerCase();
  } catch {
    return false;
  }
  if (decodificada.startsWith('/') || decodificada.includes('%')) {
    return false;
  }
  const partes: string[] = [];
  for (const parte of decodificada.split('/')) {
    if (parte === '..') {
      partes.pop();
    } else if (parte && parte !== '.') {
      partes.push(parte);
    }
  }
  return ENTRADAS_DEL_RECORRIDO.includes(partes.join('/'));
}

export function esNavegacionRecorrido(peticion: Request, url: URL, base: URL): boolean {
  return (
    peticion.method === 'GET' &&
    peticion.mode === 'navigate' &&
    url.origin === base.origin &&
    url.pathname.startsWith(base.pathname) &&
    rutaEsEntradaRecorrido(url.pathname.slice(base.pathname.length))
  );
}

export function claveDeCopia(url: URL, base: URL): string {
  const limpia = new URL(url);
  limpia.search = '';
  limpia.hash = '';
  if (limpia.pathname === base.pathname) {
    limpia.pathname += 'inicio.html';
  }
  return limpia.href;
}
