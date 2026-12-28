export class HtmlNoAdmitido extends TypeError {}

const ETIQUETAS = new Set([
  'a',
  'article',
  'aside',
  'b',
  'button',
  'caption',
  'circle',
  'dd',
  'details',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'i',
  'img',
  'legend',
  'li',
  'line',
  'ol',
  'p',
  'path',
  'rect',
  'section',
  'small',
  'span',
  'strong',
  'summary',
  'svg',
  'table',
  'tbody',
  'td',
  'template',
  'text',
  'th',
  'thead',
  'tr',
  'ul',
]);
const ATRIBUTOS = new Set([
  'alt',
  'aria-controls',
  'aria-describedby',
  'aria-expanded',
  'aria-hidden',
  'aria-label',
  'aria-labelledby',
  'aria-pressed',
  'class',
  'cx',
  'cy',
  'd',
  'fill',
  'focusable',
  'font-family',
  'font-size',
  'font-weight',
  'height',
  'hidden',
  'href',
  'hreflang',
  'id',
  'lang',
  'loading',
  'popover',
  'popovertarget',
  'r',
  'rel',
  'role',
  'rx',
  'scope',
  'sizes',
  'src',
  'srcset',
  'stroke',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-width',
  'tabindex',
  'target',
  'text-anchor',
  'title',
  'type',
  'viewbox',
  'width',
  'x',
  'x1',
  'x2',
  'y',
  'y1',
  'y2',
]);
const ESQUEMAS_DE_ENLACE = new Set(['https', 'http', 'mailto', 'tel']);
const RUTA_PROPIA = /^[a-z0-9][a-z0-9._/-]*$/i;
const CANDIDATA = /^(\S+)(?:\s+\d+(?:\.\d+)?[wx])?$/;
/**
 * @type {Readonly<Record<string, string>>}
 */
const VALORES_FIJOS = {
  target: '_blank',
  rel: 'noopener noreferrer',
  type: 'button',
  tabindex: '-1',
};

const ESPACIO = '[\\t\\n\\f\\r ]';
const NOMBRE = '[a-zA-Z][a-zA-Z0-9-]*';
const VALOR = '"[^"<]*"';
const APERTURA = new RegExp(`<(${NOMBRE})((?:${ESPACIO}+${NOMBRE}(?:=${VALOR})?)*)${ESPACIO}*/?>`, 'y');
const CIERRE = new RegExp(`</(${NOMBRE})${ESPACIO}*>`, 'y');
const COMENTARIO = /<!--[^<>-]*-->/y;
const ATRIBUTO = new RegExp(`${ESPACIO}+(${NOMBRE})(?:="([^"<]*)")?`, 'g');
const REFERENCIA = /&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});/y;
/**
 * @type {Readonly<Record<string, string>>}
 */
const REFERENCIAS_DE_DIRECCION = { amp: '&', quot: '"', lt: '<', gt: '>' };

const BASE_DECIMAL = 10;
const BASE_HEXADECIMAL = 16;
const ULTIMO_PUNTO_DE_CODIGO = 0x10ffff;
const PRIMER_SUSTITUTO = 0xd800;
const ULTIMO_SUSTITUTO = 0xdfff;

/**
 * @param {string} detalle
 * @returns {never}
 */
function rechazar(detalle) {
  throw new HtmlNoAdmitido(`El informe trae HTML que la web no admite (${detalle})`);
}

/**
 * @param {string} texto
 */
function comprobarReferencias(texto) {
  for (let posicion = texto.indexOf('&'); posicion !== -1; posicion = texto.indexOf('&', posicion + 1)) {
    REFERENCIA.lastIndex = posicion;
    if (!REFERENCIA.test(texto)) {
      rechazar('referencia de carácter incompleta');
    }
  }
}

/**
 * @param {string} valor
 * @returns {string}
 */
function direccionLeida(valor) {
  const resuelta = valor.replace(
    /&(#[xX]?)?([0-9a-zA-Z]+);/g,
    /**
     * @param {string} _
     * @param {string | undefined} numerica
     * @param {string} cuerpo
     */
    (_, numerica, cuerpo) => {
      if (!numerica) {
        return Object.hasOwn(REFERENCIAS_DE_DIRECCION, cuerpo)
          ? (REFERENCIAS_DE_DIRECCION[cuerpo] ?? rechazar('referencia en una dirección'))
          : rechazar('referencia en una dirección');
      }
      const codigo = Number.parseInt(cuerpo, numerica === '#' ? BASE_DECIMAL : BASE_HEXADECIMAL);
      return codigo > 0 && codigo <= ULTIMO_PUNTO_DE_CODIGO && (codigo < PRIMER_SUSTITUTO || codigo > ULTIMO_SUSTITUTO)
        ? String.fromCodePoint(codigo)
        : '\ufffd';
    },
  );
  return Array.from(resuelta)
    .filter((caracter) => caracter > ' ' && caracter !== '\u007f')
    .join('');
}

/**
 * @param {string} valor
 */
function comprobarEnlace(valor) {
  const esquema = /^([a-z][a-z0-9+.-]*):/i.exec(direccionLeida(valor))?.[1]?.toLowerCase();
  if (esquema !== undefined && !ESQUEMAS_DE_ENLACE.has(esquema)) {
    rechazar(`esquema ${esquema}`);
  }
}

/**
 * @param {string} nombre
 * @param {string} valor
 */
function comprobarImagen(nombre, valor) {
  const candidatas = nombre === 'srcset' ? valor.split(',').map((candidata) => candidata.trim()) : [valor];
  for (const candidata of candidatas) {
    const ruta = nombre === 'srcset' ? CANDIDATA.exec(candidata)?.[1] : candidata;
    if (ruta === undefined || !RUTA_PROPIA.test(direccionLeida(ruta))) {
      rechazar(`dirección de ${nombre}`);
    }
  }
}

/**
 * @param {string} nombre
 * @param {string} valor
 */
function comprobarValor(nombre, valor) {
  comprobarReferencias(valor);
  if (nombre === 'href') {
    comprobarEnlace(valor);
  }
  if (nombre === 'src' || nombre === 'srcset') {
    comprobarImagen(nombre, valor);
  }
  if (Object.hasOwn(VALORES_FIJOS, nombre) && valor !== VALORES_FIJOS[nombre]) {
    rechazar(`valor de ${nombre}`);
  }
}

/**
 * @param {string} texto
 */
function comprobarAtributos(texto) {
  /** @type {Set<string>} */
  const vistos = new Set();
  for (const [, nombreLeido, valor = ''] of texto.matchAll(ATRIBUTO)) {
    const nombre = (nombreLeido ?? rechazar('nombre de atributo')).toLowerCase();
    if (!ATRIBUTOS.has(nombre) && !/^data-[a-z0-9-]+$/.test(nombre)) {
      rechazar(`atributo ${nombre}`);
    }
    comprobarValor(nombre, valor);
    vistos.add(nombre);
  }
  if (vistos.has('target') && !vistos.has('rel')) {
    rechazar('target sin rel');
  }
}

/**
 * @param {string | undefined} leido
 */
function comprobarEtiqueta(leido) {
  const nombre = (leido ?? rechazar('nombre de etiqueta')).toLowerCase();
  if (!ETIQUETAS.has(nombre)) {
    rechazar(`etiqueta ${nombre}`);
  }
}

/**
 * @param {string} html
 * @returns {string}
 */
export function informeAdmitido(html) {
  let posicion = 0;
  while (posicion < html.length) {
    const siguiente = html.indexOf('<', posicion);
    const fin = siguiente === -1 ? html.length : siguiente;
    comprobarReferencias(html.slice(posicion, fin));
    if (siguiente === -1) {
      break;
    }
    COMENTARIO.lastIndex = siguiente;
    APERTURA.lastIndex = siguiente;
    CIERRE.lastIndex = siguiente;
    const comentario = COMENTARIO.exec(html);
    if (comentario) {
      posicion = siguiente + comentario[0].length;
      continue;
    }
    const apertura = APERTURA.exec(html);
    const etiqueta = apertura ?? CIERRE.exec(html) ?? rechazar('«<» que no abre ni cierra una etiqueta');
    comprobarEtiqueta(etiqueta[1]);
    if (apertura) {
      comprobarAtributos(apertura[2] ?? rechazar('atributos de etiqueta'));
    }
    posicion = siguiente + etiqueta[0].length;
  }
  return html;
}
