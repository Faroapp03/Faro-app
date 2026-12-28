import { crear } from '../dom.js';
import { escribirAtributo } from '../idioma.js';
import { s as svg } from './dibujo.js';
import { conTexto } from './ficha.js';

/** @import { Parte } from '../textos.js' */

const CIEN = 100;
export const MESES_POR_ANIO = 12;
export const DIAS_POR_ANIO = 365;

/** @param {number} valor @param {number} maximo */
export const parte = (valor, maximo) => `${Math.max(0, Math.min(1, maximo > 0 ? valor / maximo : 0)) * CIEN}%`;

/** @param {string} clase @param {Parte} [nombre] */
export function lienzo(clase, nombre) {
  const caja = crear('div', { className: `dg-g ${clase}` });
  if (nombre) {
    caja.setAttribute('role', 'group');
    escribirAtributo(caja, 'aria-label', nombre);
  }
  return caja;
}

/**
 * @param {{etiqueta: Parte, valor: number}[]} filas
 * @param {(valor: number) => string} escribir
 * @param {Parte} [nombre]
 */
export function barrasDivergentes(filas, escribir, nombre) {
  const tope = Math.max(...filas.map(({ valor }) => Math.abs(valor))) || 1;
  const caja = lienzo('dg-g-divergente', nombre);
  for (const { etiqueta, valor } of filas) {
    const barra = crear('span', {
      className: `dg-g-barra ${valor < 0 ? 'dg-g-baja' : 'dg-g-sube'}`,
      title: escribir(valor),
    });
    barra.style.setProperty('--ancho', parte(Math.abs(valor), tope * 2));
    caja.append(
      crear(
        'div',
        { className: 'dg-g-fila' },
        conTexto('span', { className: 'dg-g-etiqueta' }, etiqueta),
        crear('span', { className: 'dg-g-pista' }, barra),
        crear('strong', { className: 'dg-g-valor', textContent: escribir(valor) }),
      ),
    );
  }
  return caja;
}

const LEYENDA_EN_REJILLA = 'dg-g-apilada-leyenda--rejilla';
const HOLGURA_DE_LA_LEYENDA = 4;

/**
 * @param {{etiqueta: Parte, valor: number, tono: string}[]} partes
 * @param {(valor: number) => string} escribir
 * @param {Parte} [nombre]
 */
export function barraApilada(partes, escribir, nombre) {
  const total = partes.reduce((suma, { valor }) => suma + valor, 0) || 1;
  const barra = crear('div', { className: 'dg-g-apilada-barra' });
  const leyenda = crear('div', { className: 'dg-g-apilada-leyenda' });
  for (const { etiqueta, valor, tono } of partes) {
    const tramo = crear('span', { className: `dg-g-tramo dg-g-${tono}`, title: escribir(valor) });
    tramo.style.setProperty('--ancho', parte(valor, total));
    barra.append(tramo);
    const nota = crear(
      'span',
      { className: `dg-g-apilada-nota dg-g-${tono}` },
      crear('strong', { textContent: escribir(valor) }),
      conTexto('span', {}, etiqueta),
    );
    nota.style.setProperty('--ancho', parte(valor, total));
    leyenda.append(nota);
  }
  const caja = lienzo('dg-g-apilada', nombre);
  caja.append(barra, leyenda);
  if (typeof ResizeObserver !== 'undefined') {
    let anchoMedido = -1;
    new ResizeObserver(() => {
      if (caja.clientWidth === anchoMedido) {
        return;
      }
      anchoMedido = caja.clientWidth;
      leyenda.classList.remove(LEYENDA_EN_REJILLA);
      const anchoDelTexto = (/** @type {Element} */ texto) => {
        const rango = document.createRange();
        rango.selectNodeContents(texto);
        return rango.getBoundingClientRect().width;
      };
      const noCabe = [...leyenda.children].some((nota) =>
        [...nota.children].some((texto) => anchoDelTexto(texto) + HOLGURA_DE_LA_LEYENDA > nota.clientWidth),
      );
      leyenda.classList.toggle(LEYENDA_EN_REJILLA, noCabe);
    }).observe(caja);
  }
  return caja;
}

/**
 * @param {{etiqueta: Parte, valor: number, tono?: string}[]} filas
 * @param {(valor: number) => string} escribir
 * @param {Parte} [nombre]
 */
export function columnas(filas, escribir, nombre) {
  const tope = Math.max(...filas.map(({ valor }) => valor)) || 1;
  const caja = lienzo('dg-g-columnas', nombre);
  caja.style.setProperty('--columnas', String(filas.length));
  for (const { etiqueta, valor, tono = 'propio' } of filas) {
    const columna = crear('span', { className: `dg-g-columna dg-g-${tono}`, title: escribir(valor) });
    columna.style.setProperty('--fraccion', String(Math.max(0, Math.min(1, valor / tope))));
    caja.append(
      crear(
        'div',
        { className: 'dg-g-celda' },
        crear(
          'span',
          { className: 'dg-g-hueco' },
          crear('strong', { className: 'dg-g-valor', textContent: escribir(valor) }),
          columna,
        ),
        conTexto('span', { className: 'dg-g-etiqueta' }, etiqueta),
      ),
    );
  }
  return caja;
}

const ROSQUILLA = Object.freeze({ lado: 42, radio: 15.9, giro: 25 });

/**
 * @param {{etiqueta: Parte, valor: number, tono?: string}[]} filas
 * @param {(valor: number) => string} escribir
 * @param {{cuenta: Parte, nombre?: Parte}} rotulos
 */
export function rosquillas(filas, escribir, { cuenta, nombre }) {
  const caja = lienzo('dg-g-rosquillas', nombre);
  caja.style.setProperty('--columnas', String(filas.length));
  const { lado, radio, giro } = ROSQUILLA;
  for (const { etiqueta, valor, tono = 'propio' } of filas) {
    const dibujo = svg('svg', { viewBox: `0 0 ${lado} ${lado}`, 'aria-hidden': 'true' });
    const centro = { cx: lado / 2, cy: lado / 2, r: radio };
    const parteLlena = Math.max(0, Math.min(CIEN, valor));
    dibujo.append(
      svg('circle', { class: 'dg-g-rosquilla-pista', ...centro }),
      svg('circle', {
        class: 'dg-g-rosquilla-parte',
        ...centro,
        pathLength: CIEN,
        'stroke-dasharray': `${parteLlena} ${CIEN - parteLlena}`,
        'stroke-dashoffset': giro,
      }),
    );
    caja.append(
      crear(
        'div',
        { className: `dg-g-rosquilla dg-g-${tono}`, title: escribir(valor) },
        crear(
          'span',
          { className: 'dg-g-rosquilla-anillo' },
          dibujo,
          crear('strong', { textContent: escribir(valor) }),
        ),
        conTexto('span', { className: 'dg-g-rosquilla-cuenta' }, cuenta),
        conTexto('span', { className: 'dg-g-etiqueta' }, etiqueta),
      ),
    );
  }
  return caja;
}

/**
 * @param {{etiqueta: Parte, valor: number, tono?: string}[]} filas
 * @param {(valor: number) => Parte} escribir
 * @param {{maximo?: number, nombre?: Parte}} [opciones]
 */
export function barras(filas, escribir, { maximo, nombre } = {}) {
  const tope = maximo ?? (Math.max(...filas.map(({ valor }) => valor)) || 1);
  const caja = lienzo('dg-g-barras', nombre);
  for (const { etiqueta, valor, tono = 'propio' } of filas) {
    const barra = crear('span', { className: `dg-g-barra dg-g-${tono}` });
    escribirAtributo(barra, 'title', escribir(valor));
    barra.style.setProperty('--ancho', parte(valor, tope));
    caja.append(
      crear(
        'div',
        { className: 'dg-g-fila' },
        conTexto('span', { className: 'dg-g-etiqueta' }, etiqueta),
        conTexto('strong', { className: 'dg-g-valor' }, escribir(valor)),
        crear('span', { className: 'dg-g-pista' }, barra),
      ),
    );
  }
  return caja;
}

/**
 * @param {{indicador: Parte, mujeres: number, hombres: number, escribir: (valor: number) => string,
 * diferencia: Parte, lectura: Parte, ambito: Parte}[]} filas
 * @param {{mujeres: Parte, hombres: Parte, diferencia: Parte, nombre?: Parte}} rotulos
 */
export function cuadroSinoptico(filas, { mujeres, hombres, diferencia, nombre }) {
  const caja = lienzo('dg-g-sinoptico', nombre);
  caja.append(
    crear(
      'p',
      { className: 'dg-g-leyenda' },
      crear('span', { className: 'dg-g-clave dg-g-mujeres' }, conTexto('span', {}, mujeres)),
      crear('span', { className: 'dg-g-clave dg-g-hombres' }, conTexto('span', {}, hombres)),
      conTexto('span', { className: 'dg-g-leyenda-diferencia' }, diferencia),
    ),
  );
  for (const fila of filas) {
    const tope = Math.max(fila.mujeres, fila.hombres) || 1;
    const par = (/** @type {'mujeres' | 'hombres'} */ quien) => {
      const barra = crear('span', { className: `dg-g-barra dg-g-${quien}`, title: fila.escribir(fila[quien]) });
      barra.style.setProperty('--ancho', parte(fila[quien], tope));
      return crear(
        'span',
        { className: 'dg-g-par' },
        conTexto('span', { className: 'solo-lectores' }, quien === 'mujeres' ? mujeres : hombres),
        crear('span', { className: 'dg-g-pista' }, barra),
        crear('strong', { textContent: fila.escribir(fila[quien]) }),
      );
    };
    caja.append(
      crear(
        'div',
        { className: 'dg-g-fila' },
        crear(
          'span',
          { className: 'dg-g-indicador' },
          conTexto('span', {}, fila.indicador),
          conTexto('small', {}, fila.ambito),
        ),
        crear('span', { className: 'dg-g-pares' }, par('mujeres'), par('hombres')),
        diferenciaDe(fila),
      ),
    );
  }
  return caja;
}

/**
 * @param {{diferencia: Parte, lectura: Parte}} fila
 */
function diferenciaDe({ diferencia, lectura }) {
  return crear(
    'span',
    { className: 'dg-g-diferencia dg-g-mujeres' },
    conTexto('strong', { className: 'dg-g-diferencia-cifra' }, diferencia),
    conTexto('small', {}, lectura),
  );
}

/**
 * @param {{etiqueta: Parte, mujeres: number}[]} filas
 * @param {(valor: number) => string} escribir
 * @param {{mujeres: Parte, hombres: Parte, nombre?: Parte}} rotulos
 */
export function reparto(filas, escribir, { mujeres, hombres, nombre }) {
  const caja = lienzo('dg-g-reparto', nombre);
  caja.append(
    crear(
      'p',
      { className: 'dg-g-leyenda' },
      crear('span', { className: 'dg-g-clave dg-g-mujeres' }, conTexto('span', {}, mujeres)),
      crear('span', { className: 'dg-g-clave dg-g-hombres' }, conTexto('span', {}, hombres)),
    ),
  );
  for (const { etiqueta, mujeres: parteMujeres } of filas) {
    const ellas = crear('span', { className: 'dg-g-tramo dg-g-mujeres' });
    ellas.style.setProperty('--ancho', parte(parteMujeres, CIEN));
    const ellos = crear('span', { className: 'dg-g-tramo dg-g-hombres' });
    ellos.style.setProperty('--ancho', parte(CIEN - parteMujeres, CIEN));
    caja.append(
      crear(
        'div',
        { className: 'dg-g-fila' },
        conTexto('span', { className: 'dg-g-etiqueta' }, etiqueta),
        crear(
          'span',
          { className: 'dg-g-reparto-barra' },
          ellas,
          ellos,
          conTexto('span', { className: 'solo-lectores' }, mujeres),
          crear('strong', { className: 'dg-g-reparto-cifra', textContent: escribir(parteMujeres) }),
        ),
        conTexto('span', { className: 'solo-lectores' }, hombres),
        crear('strong', { className: 'dg-g-fuera', textContent: escribir(CIEN - parteMujeres) }),
      ),
    );
  }
  return caja;
}

/**
 * @param {{etiqueta: Parte, valor: number}[]} filas
 * @param {(valor: number) => string} escribir
 * @param {{parte: Parte, resto: Parte, nombre?: Parte}} rotulos
 */
export function partesDeCien(filas, escribir, { parte: nombreDeLaParte, resto, nombre }) {
  const caja = lienzo('dg-g-cien', nombre);
  caja.append(
    crear(
      'p',
      { className: 'dg-g-leyenda' },
      crear('span', { className: 'dg-g-clave dg-g-mujeres' }, conTexto('span', {}, nombreDeLaParte)),
      crear('span', { className: 'dg-g-clave dg-g-mujeres-suave' }, conTexto('span', {}, resto)),
    ),
  );
  for (const { etiqueta, valor } of filas) {
    const lleno = crear('span', { className: 'dg-g-cien-parte', textContent: escribir(valor), title: escribir(valor) });
    lleno.style.setProperty('--ancho', parte(valor, CIEN));
    const hueco = crear('span', { className: 'dg-g-cien-resto' });
    hueco.style.setProperty('--ancho', parte(CIEN - valor, CIEN));
    caja.append(
      crear(
        'div',
        { className: 'dg-g-fila' },
        conTexto('span', { className: 'dg-g-etiqueta' }, etiqueta),
        crear(
          'span',
          { className: 'dg-g-cien-barra' },
          conTexto('span', { className: 'solo-lectores' }, nombreDeLaParte),
          lleno,
          hueco,
        ),
        conTexto('span', { className: 'solo-lectores' }, resto),
        crear('strong', { className: 'dg-g-fuera', textContent: `−${escribir(CIEN - valor)}` }),
      ),
    );
  }
  return caja;
}

/**
 * @param {number} dias
 * @param {{rotulo: Parte, nombre?: Parte}} textos
 */
export function tiraDeMeses(dias, { rotulo, nombre }) {
  const diasPorMes = DIAS_POR_ANIO / MESES_POR_ANIO;
  const meses = dias / diasPorMes;
  const caja = lienzo('dg-g-meses', nombre);
  const tira = crear('span', { className: 'dg-g-meses-tira' });
  for (let mes = 0; mes < MESES_POR_ANIO; mes += 1) {
    const casilla = crear('i', {});
    casilla.style.setProperty('--lleno', parte(Math.max(0, Math.min(1, meses - mes)), 1));
    tira.append(casilla);
  }
  caja.append(tira, conTexto('p', { className: 'dg-g-meses-rotulo' }, rotulo));
  return caja;
}
