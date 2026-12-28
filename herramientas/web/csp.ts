import { EXTENSIONES } from '../../src/plataforma/extensiones.ts';
import { sinComentariosJs } from './comentarios-js.ts';
import { aperturas, type Etiqueta, etiquetasDe, sinComentariosHtml } from './etiquetas.ts';
import { CLASICOS_DE_LA_CABECERA, copiaConHuellaAdmitida } from './guiones-con-huella.ts';
import { leer, SERVICE_WORKER, WEB } from './publicados.ts';
import { OTRO_ORIGEN, rutasDeSrcset } from './referencias.ts';

export const SCRIPTS_CLASICOS: ReadonlySet<string> = new Set(CLASICOS_DE_LA_CABECERA.map(({ fuente }) => fuente));
const META_PELIGROSA = /<meta\b[^>]*\bhttp-equiv\s*=\s*["']?(?:refresh|set-cookie)\b/i;
const ATRIBUTOS_DE_RECURSO = new Set(['src', 'srcset', 'poster', 'data', 'action', 'formaction']);
const HREF_DE_RECURSO = new Set(['link', 'use', 'image', 'base']);

const MANEJADOR_PEGADO = /[\s/"']on[a-z]+\s*=/i;
const VALOR_DE_ATRIBUTO = /=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
const ESQUEMA_PELIGROSO = /^(?:javascript|vbscript):|^data:text\/html/i;
const ENTIDADES_CON_NOMBRE: Readonly<Record<string, string>> = { tab: '\t', newline: '\n', colon: ':' };

const MAYOR_PUNTO_DE_CODIGO = 0x10ffff;

function problemaDeScript(pagina: string, { atributos, texto }: Etiqueta, web: string): string | null {
  const src = atributos.get('src');
  if (!src && atributos.get('type') === 'importmap') {
    return null;
  }
  if (!src) {
    return `${pagina}: script en línea (${texto})`;
  }
  if (OTRO_ORIGEN.test(src)) {
    return `${pagina}: script de otro origen (${src})`;
  }
  const rutaPropia = decodeURIComponent(new URL(src, new URL(pagina, 'https://faro.invalid/')).pathname.slice(1));
  const clasico = SCRIPTS_CLASICOS.has(rutaPropia) || copiaConHuellaAdmitida(pagina, rutaPropia, web);
  if (!clasico && atributos.get('type') !== 'module') {
    return `${pagina}: ${src} no es un módulo`;
  }
  return null;
}

function problemasDeAtributos(pagina: string, { nombre, atributos }: Etiqueta): string[] {
  const problemas: string[] = [];
  for (const [atributo, valor] of atributos) {
    if (atributo === 'style') {
      problemas.push(`${pagina}: atributo style en <${nombre}> (la CSP no lo admite)`);
    }
    if (atributo.startsWith('on')) {
      problemas.push(`${pagina}: manejador en línea (${atributo}) en <${nombre}>`);
    }
    if (atributo === 'srcdoc') {
      problemas.push(`${pagina}: documento incrustado con srcdoc en <${nombre}>`);
    }
    if (/^\s*javascript:/i.test(valor ?? '')) {
      problemas.push(`${pagina}: ${atributo}="javascript:…" en <${nombre}>`);
    }
  }
  return problemas;
}

function recursosDe({ nombre, atributos }: Etiqueta): string[] {
  const recursos: string[] = [];
  for (const [atributo, valor] of atributos) {
    if (valor === null) {
      continue;
    }
    if (atributo === 'srcset') {
      recursos.push(...rutasDeSrcset(valor));
    } else if (ATRIBUTOS_DE_RECURSO.has(atributo)) {
      recursos.push(valor);
    } else if ((atributo === 'href' || atributo === 'xlink:href') && HREF_DE_RECURSO.has(nombre)) {
      recursos.push(valor);
    }
  }
  return recursos;
}

function caracter(codigo: number): string {
  return codigo > 0 && codigo <= MAYOR_PUNTO_DE_CODIGO ? String.fromCodePoint(codigo) : '';
}

function comoDireccion(valor: string): string {
  return valor
    .replace(/&#x([0-9a-f]+);?/gi, (_, hexadecimal: string) => caracter(Number.parseInt(hexadecimal, 16)))
    .replace(/&#(\d+);?/g, (_, decimal: string) => caracter(Number(decimal)))
    .replace(/&(tab|newline|colon);/gi, (_, nombre: string) => ENTIDADES_CON_NOMBRE[nombre.toLowerCase()] ?? '')
    .replace(/[\s\p{Cc}]/gu, '');
}

function problemasEscondidos(pagina: string, html: string): string[] {
  const problemas: string[] = [];
  for (const [etiqueta] of sinComentariosHtml(html).matchAll(/<[a-z][^>]*>/gi)) {
    if (MANEJADOR_PEGADO.test(etiqueta)) {
      problemas.push(`${pagina}: manejador en línea escondido en ${etiqueta}`);
    }
    const valores = [...etiqueta.matchAll(VALOR_DE_ATRIBUTO)].map(([, doble, simple, sin]) => doble ?? simple ?? sin);
    if (valores.some((valor) => ESQUEMA_PELIGROSO.test(comoDireccion(valor ?? '')))) {
      problemas.push(`${pagina}: dirección que ejecuta código escondida en ${etiqueta}`);
    }
  }
  return problemas;
}

export function comprobarCspHtml(pagina: string, html: string, web: string = WEB): string[] {
  const visible = sinComentariosHtml(html);
  const etiquetas = aperturas(etiquetasDe(visible));
  const problemas = etiquetas.flatMap((etiqueta) => problemasDeAtributos(pagina, etiqueta));
  if (/<style[\s>]/i.test(visible)) {
    problemas.push(`${pagina}: bloque <style> en línea`);
  }
  if (META_PELIGROSA.test(visible)) {
    problemas.push(`${pagina}: <meta http-equiv> que recarga, redirige o fija cookies`);
  }
  for (const script of etiquetas.filter((etiqueta) => etiqueta.nombre === 'script')) {
    const problema = problemaDeScript(pagina, script, web);
    if (problema) {
      problemas.push(problema);
    }
  }
  const externos = etiquetas
    .filter((etiqueta) => etiqueta.nombre !== 'script')
    .flatMap((etiqueta) => recursosDe(etiqueta).map((recurso) => ({ etiqueta: etiqueta.nombre, recurso })))
    .filter(({ recurso }) => OTRO_ORIGEN.test(recurso));
  for (const { etiqueta, recurso } of externos) {
    problemas.push(`${pagina}: <${etiqueta}> carga un recurso de otro origen (${recurso})`);
  }
  return problemas.length ? problemas : problemasEscondidos(pagina, html);
}

const CARPETAS_DE_JAVASCRIPT: readonly string[] = [
  'scripts/',
  'idiomas/',
  'administracion/',
  ...EXTENSIONES.flatMap(({ excepcionesCsp }) => excepcionesCsp.carpetasDeJavaScript),
];
const HTML_INSERTADO: Readonly<Record<string, number>> = {
  'scripts/recorrido/paso-informe.js': 1,
  'scripts/dom.js': 3,
  ...Object.fromEntries(EXTENSIONES.flatMap(({ excepcionesCsp }) => Object.entries(excepcionesCsp.htmlInsertado))),
};
const INSERCIONES_DE_HTML = new RegExp(
  [
    '\\b(?:inner|outer)HTML\\b',
    'insertAdjacentHTML',
    '\\bDOMParser\\b',
    'createContextualFragment',
    'setHTMLUnsafe',
    'parseHTMLUnsafe',
    '\\bsrcdoc\\b',
    'document\\.write',
  ].join('|'),
  'g',
);
const ATRIBUTO_STYLE = /['"`]style['"`]/;
const EVALUA_CODIGO =
  /\b(?:eval|importScripts)\s*\(|\[\s*['"`](?:eval|importScripts|Function)['"`]\s*\]|\bFunction\s*\(|\bnew\s+Function\b|\bset(?:Timeout|Interval)\s*\(\s*['"`]/;
const DIRECCION_EXTERNA = /['"`]((?:[a-z][a-z0-9+.-]*:)?\/\/[^'"`]*)['"`]/gi;
const ESPACIOS_DE_NOMBRES = new Set(['http://www.w3.org/2000/svg']);
interface Sumidero {
  patron: RegExp;
  motivo: string;
  cuenta?: (script: string, codigo: string) => boolean;
}
const SUMIDEROS_SIN_POLITICA: readonly Sumidero[] = [
  { patron: /new\s+(?:Shared)?Worker\((?!\s*urlDeGuion\()/, motivo: 'arranca un Worker sin urlDeGuion' },
  { patron: /serviceWorker\.register\((?!\s*urlDeGuion\()/, motivo: 'registra el service worker sin urlDeGuion' },
  {
    patron: /\.src\s*=(?!=|\s*urlDeGuion\()/,
    motivo: 'da dirección a un guion sin urlDeGuion',
    cuenta: (_script, codigo) => /createElement\(\s*['"`]script['"`]/.test(codigo),
  },
  {
    patron: /\b(?:inner|outer)HTML\s*=(?!=|\s*htmlDeConfianza\()/,
    motivo: 'inserta HTML sin htmlDeConfianza',
    cuenta: (script) => Object.hasOwn(HTML_INSERTADO, script),
  },
];

const ENLACES_INFORMATIVOS: Readonly<Record<string, readonly string[]>> = {
  'scripts/recorrido/plan-formacion/acreditacion-documento.js': [
    'https://tramits.gencat.cat/es/tramits/tramits-temes/21900_Acreditat',
    'https://tramits.gencat.cat/ca/tramits/tramits-temes/21900_Acreditat',
    'https://fp.gencat.cat/ca/detalls/article/Cercador-de-Punts-dInformacio-i-Orientacio-professionals',
  ],
  'scripts/recorrido/plan-formacion/contactos-proveedores.js': [
    'https://www.cibervoluntarios.org/es/contacto',
    'https://cibernarium.barcelonactiva.cat/contacte',
    'https://www.life-global.org/es/help',
    'https://ciber.be/introduccion-ecommerce',
  ],
  ...Object.fromEntries(
    EXTENSIONES.flatMap(({ excepcionesCsp }) => Object.entries(excepcionesCsp.enlacesInformativos)),
  ),
};
const ACCESO_DE_RED = /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b|\bimport\s*\(/;

function problemasDeOtroOrigen(script: string, js: string): string[] {
  const enlaces = ACCESO_DE_RED.test(sinComentariosJs(js)) ? [] : (ENLACES_INFORMATIVOS[script] ?? []);
  const externas = [...js.matchAll(DIRECCION_EXTERNA)]
    .map(([, direccion = '']) => direccion)
    .filter((direccion) => !ESPACIOS_DE_NOMBRES.has(direccion) && !enlaces.includes(direccion));
  return externas.length ? [`${script}: pide un recurso de otro origen (${externas.join(', ')})`] : [];
}

function problemasDeConfianza(script: string, js: string): string[] {
  const codigo = sinComentariosJs(js);
  return SUMIDEROS_SIN_POLITICA.filter(
    ({ patron, cuenta }) => patron.test(codigo) && (cuenta?.(script, codigo) ?? true),
  ).map(({ motivo }) => `${script}: ${motivo} (scripts/confianza.js)`);
}

export function comprobarCspScript(script: string, js: string): string[] {
  const problemas: string[] = [];
  const inserciones = [...sinComentariosJs(js).matchAll(INSERCIONES_DE_HTML)].length;
  if (inserciones !== (HTML_INSERTADO[script] ?? 0)) {
    problemas.push(`${script}: inserta HTML fuera del punto documentado`);
  }
  if (EVALUA_CODIGO.test(sinComentariosJs(js))) {
    problemas.push(`${script}: evalúa código o carga guiones (la CSP no lo admite)`);
  }
  if (ATRIBUTO_STYLE.test(js)) {
    problemas.push(`${script}: escribe un atributo style`);
  }
  return [...problemas, ...problemasDeConfianza(script, js), ...problemasDeOtroOrigen(script, js)];
}

export function scriptsRevisados(publicados: readonly string[]): string[] {
  return publicados.filter(
    (archivo) =>
      archivo === SERVICE_WORKER ||
      (CARPETAS_DE_JAVASCRIPT.some((carpeta) => archivo.startsWith(carpeta)) && archivo.endsWith('.js')),
  );
}

export function comprobarCspScripts(
  publicados: readonly string[],
  web: string = WEB,
  paquete?: ReadonlyMap<string, Uint8Array>,
): string[] {
  return scriptsRevisados(publicados.filter((archivo) => !paquete?.has(archivo))).flatMap((script) =>
    comprobarCspScript(script, leer(script, web)),
  );
}
