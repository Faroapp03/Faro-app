import { PaginaIncompleta } from '../dom.js';
import { datos } from './catalogo.js';
import { plano } from './terminos.js';
import { textos } from './textos.js';

/** @import { Idioma } from './textos.js' */
/** @param {string} s @param {ParentNode} [base] */
export function obtener(s, base = document) {
  const nodo = base.querySelector(s);
  if (!(nodo instanceof HTMLElement)) {
    throw new PaginaIncompleta(s);
  }
  return nodo;
}
/** @param {string} selector */
export function todos(selector) {
  return [...document.querySelectorAll(selector)].filter((nodo) => nodo instanceof HTMLElement);
}
/** @returns {Idioma} */
export const idiomaLocal = () => (document.documentElement.lang.startsWith('ca') ? 'ca' : 'es');
export const estado = { idioma: idiomaLocal(), consulta: '', familia: '', nivel: '', orden: 'nombre', pagina: 1 };
export const n = () => (estado.idioma === 'ca' ? 1 : 0);
/** @param {string} clave @param {Record<string,number|string>} [valores] */
export function t(clave, valores = {}) {
  return (textos[estado.idioma][clave] ?? clave).replace(/\{(\w+)\}/g, (_, k) => String(valores[k] ?? ''));
}
export { cifra } from '../cifras.js';
/** @template {keyof HTMLElementTagNameMap} T
 * @param {T} etiqueta @param {Record<string,string|boolean|number|undefined|null>} [atributos]
 * @param {...(string | Node | null)} hijos */
export function crear(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (valor === false || valor === null || valor === undefined) {
      continue;
    }
    if (clave === 'texto') {
      nodo.textContent = String(valor);
    } else {
      nodo.setAttribute(clave, valor === true ? '' : String(valor));
    }
  }
  nodo.append(...hijos.filter((h) => h !== null && h !== undefined));
  return nodo;
}
/** @param {string} clase @param {...string} trazos */
export function icono(clase, ...trazos) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', clase);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of trazos) {
    const trazo = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    trazo.setAttribute('d', d);
    svg.append(trazo);
  }
  return svg;
}

const VACIAS = new Set([
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
  'en',
  'un',
  'una',
  'y',
  'o',
  'a',
  'con',
  'per',
  'i',
  'els',
  'les',
  'amb',
  'soy',
  'soc',
  'trabajo',
  'treballo',
]);

const MIN_RAIZ = 5,
  FRACCION = 0.7,
  LARGO = 6;
/** @param {string} palabra */
export const raizDe = (palabra) =>
  palabra.length >= LARGO ? palabra.slice(0, Math.max(MIN_RAIZ, Math.ceil(palabra.length * FRACCION))) : palabra;
/** @param {string} consulta */
export const palabrasDe = (consulta) =>
  plano(consulta)
    .split(/[^a-z0-9·]+/)
    .filter((p) => p.length > 1 && !VACIAS.has(p));
/** @param {string} codigo */
export function nombreOcupacion(codigo) {
  const titulo = datos.ocupaciones[codigo]?.[n()] ?? codigo;
  const [a, b, ...resto] = titulo.split('/').map((x) => x.trim().split(' '));
  if (!a || !b || resto.length || a.length !== b.length) {
    return titulo;
  }
  return a
    .map((x, i) => {
      if (x === b[i]) {
        return x;
      }
      const abreviado = b[i] === `${x}a` || (/[oe]$/.test(x) && b[i] === `${x.slice(0, -1)}a`);
      return `${x}/${abreviado ? 'a' : b[i]}`;
    })
    .join(' ');
}
/** @param {string} texto @param {string[]} palabras */
export function marcado(texto, palabras) {
  if (!palabras.length) {
    return [texto];
  }
  /** @type {string[]} */
  const limpio = [];
  /** @type {number[]} */
  const lugar = [];
  [...texto].forEach((letra, i) => {
    for (const c of plano(letra)) {
      limpio.push(c);
      lugar.push(i);
    }
  });
  const letras = [...texto];
  const dentro = new Array(letras.length).fill(false);
  const junto = limpio.join('');
  for (const palabra of palabras) {
    const trozo = junto.includes(palabra) ? palabra : raizDe(palabra);
    const m = new RegExp(`(^|[^a-z0-9])(${trozo}[a-z0-9]*)`).exec(junto);
    if (m) {
      for (let i = m.index + (m[1]?.length ?? 0); i < m.index + m[0].length; i += 1) {
        dentro[lugar[i] ?? i] = true;
      }
    }
  }
  /** @type {(string|HTMLElement)[]} */
  const partes = [];
  let actual = '';
  letras.forEach((letra, i) => {
    actual += letra;
    if (i === letras.length - 1 || dentro[i + 1] !== dentro[i]) {
      partes.push(dentro[i] ? crear('mark', { texto: actual }) : actual);
      actual = '';
    }
  });
  return partes;
}

export function pintarTextos() {
  for (const nodo of todos('main [data-t]')) {
    nodo.textContent = t(nodo.dataset.t ?? '');
  }
  for (const nodo of todos('main [data-t-aria]')) {
    nodo.setAttribute('aria-label', t(nodo.dataset.tAria ?? ''));
  }
  for (const nodo of todos('main [data-t-placeholder]')) {
    nodo.setAttribute('placeholder', t(nodo.dataset.tPlaceholder ?? ''));
  }
  for (const nodo of todos('main [data-telefono]')) {
    nodo.textContent = datos.punto.telefono;
    nodo.setAttribute('href', `tel:+34${datos.punto.telefono.replace(/\s/g, '')}`);
  }
  const enlaces = {
    punto: datos.punto.url,
    orientacion: datos.enlaces.orientacion.ca,
    tramite: datos.enlaces.tramite[estado.idioma],
    expedicion: datos.enlaces.expedicion.ca,
  };
  for (const [clave, url] of Object.entries(enlaces)) {
    for (const a of todos(`main [data-enlace="${clave}"]`)) {
      a.setAttribute('href', url);
    }
  }
  document.title = `${t('titulo')} · Faro`;
}
