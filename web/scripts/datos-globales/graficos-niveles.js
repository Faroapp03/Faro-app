import { crear } from '../dom.js';
import { escribirAtributo } from '../idioma.js';
import { conTexto } from './ficha.js';
import { lienzo, parte } from './graficos-diapositiva.js';

/**
 * @import { Parte } from '../textos.js'
 * @typedef {{exposicion: (nivel: number) => Parte, cuenta: (cuantas: number, total: number) => Parte,
 * boton: (grupo: Parte, nivel: number, cuantas: number, total: number) => Parte, cerrar: Parte}} RotulosDelCartel
 * @typedef {{etiqueta: Parte, niveles: number[], ocupaciones: {nivel: number, nombre: Parte}[]}} FilaDeNiveles
 * @typedef {{etiqueta: Parte, nivel: number, n: number, total: number, nombres: {nivel: number, nombre: Parte}[]}} TramoDeNiveles
 * @typedef {{caja: HTMLElement, cartel: HTMLElement, abierto: HTMLButtonElement | null, fijo: boolean,
 * devolviendoFoco: boolean}} EstadoDelCartel
 */

const LISTA_LARGA = 8;
export const NIVELES_DE_EXPOSICION = 5;
const SEPARACION_DEL_CARTEL = 6;

let carteles = 0;

/** @param {Parte} menos @param {Parte} mas @param {Parte} nota */
function escalaDeNiveles(menos, mas, nota) {
  return crear(
    'div',
    { className: 'dg-g-niveles-escala' },
    conTexto('p', { className: 'dg-g-niveles-nota' }, nota),
    crear(
      'p',
      { className: 'dg-g-niveles-clave' },
      conTexto('span', {}, menos),
      crear(
        'span',
        { className: 'dg-g-niveles-muestra' },
        ...Array.from({ length: NIVELES_DE_EXPOSICION }, (_, i) => crear('i', { className: `dg-g-nivel-${i + 1}` })),
      ),
      conTexto('span', {}, mas),
    ),
  );
}

/**
 * @param {HTMLElement} caja
 * @returns {EstadoDelCartel}
 */
function cartelDe(caja) {
  carteles += 1;
  const cartel = crear('div', { className: 'dg-g-cartel', id: `dg-g-cartel-${carteles}` });
  cartel.hidden = true;
  return { caja, cartel, abierto: null, fijo: false, devolviendoFoco: false };
}

/** @param {EstadoDelCartel} estado */
function cerrar(estado) {
  estado.abierto?.setAttribute('aria-expanded', 'false');
  estado.abierto = null;
  estado.fijo = false;
  estado.cartel.hidden = true;
}

/**
 * @param {EstadoDelCartel} estado
 * @param {HTMLButtonElement} boton
 * @param {() => HTMLElement[]} contenido
 */
function abrir(estado, boton, contenido) {
  const { caja, cartel } = estado;
  if (estado.abierto !== boton) {
    estado.abierto?.setAttribute('aria-expanded', 'false');
    estado.abierto = boton;
    boton.setAttribute('aria-expanded', 'true');
    cartel.replaceChildren(...contenido());
  }
  cartel.hidden = false;
  const marco = caja.getBoundingClientRect();
  const tramo = boton.getBoundingClientRect();
  const fila = boton.closest('.dg-g-fila')?.getBoundingClientRect() ?? tramo;
  const ancho = cartel.offsetWidth;
  const izquierda = tramo.left + tramo.width / 2 - marco.left - ancho / 2;
  cartel.style.left = `${Math.max(0, Math.min(marco.width - ancho, izquierda))}px`;
  cartel.style.top = `${fila.bottom - marco.top + SEPARACION_DEL_CARTEL}px`;
}

/**
 * @param {EstadoDelCartel} estado
 * @param {HTMLButtonElement} boton
 * @param {Parte} rotulo
 */
function equisDelCartel(estado, boton, rotulo) {
  const equis = crear('button', { type: 'button', className: 'dg-g-cartel-cerrar', textContent: '×' });
  escribirAtributo(equis, 'aria-label', rotulo);
  equis.addEventListener('click', () => {
    cerrar(estado);
    estado.devolviendoFoco = true;
    boton.focus({ preventScroll: true });
    estado.devolviendoFoco = false;
  });
  return equis;
}

/**
 * @param {EstadoDelCartel} estado
 * @param {HTMLButtonElement} boton
 * @param {TramoDeNiveles} tramo
 * @param {RotulosDelCartel} rotulos
 * @returns {HTMLElement[]}
 */
function contenidoDelCartel(estado, boton, { etiqueta, nivel, n, total, nombres }, rotulos) {
  return [
    crear(
      'div',
      { className: 'dg-g-cartel-cabeza' },
      conTexto('p', { className: 'dg-g-cartel-grupo' }, etiqueta),
      equisDelCartel(estado, boton, rotulos.cerrar),
    ),
    crear(
      'p',
      { className: 'dg-g-cartel-nivel' },
      crear('i', { className: `dg-g-nivel-${nivel}` }),
      conTexto('span', {}, rotulos.exposicion(nivel)),
    ),
    conTexto('p', { className: 'dg-g-cartel-cuenta' }, rotulos.cuenta(n, total)),
    crear(
      'ul',
      { className: `dg-g-cartel-lista${nombres.length > LISTA_LARGA ? ' dg-g-cartel-lista--larga' : ''}` },
      ...nombres.map((o) => conTexto('li', {}, o.nombre)),
    ),
  ];
}

/**
 * @param {EstadoDelCartel} estado
 * @param {TramoDeNiveles} tramo
 * @param {RotulosDelCartel} rotulos
 */
function botonDelTramo(estado, tramo, rotulos) {
  const { etiqueta, nivel, n, total } = tramo;
  const boton = crear('button', { type: 'button', className: `dg-g-tramo dg-g-nivel-${nivel}` });
  boton.style.setProperty('--ancho', parte(n, total));
  boton.setAttribute('aria-expanded', 'false');
  boton.setAttribute('aria-controls', estado.cartel.id);
  escribirAtributo(boton, 'aria-label', rotulos.boton(etiqueta, nivel, n, total));
  const contenido = () => contenidoDelCartel(estado, boton, tramo, rotulos);
  boton.addEventListener('pointerenter', (evento) => {
    if (evento.pointerType === 'mouse' && !estado.fijo) {
      abrir(estado, boton, contenido);
    }
  });
  boton.addEventListener('focus', () => {
    if (!estado.fijo && !estado.devolviendoFoco) {
      abrir(estado, boton, contenido);
    }
  });
  boton.addEventListener('click', () => {
    if (estado.abierto === boton && estado.fijo) {
      cerrar(estado);
      return;
    }
    abrir(estado, boton, contenido);
    estado.fijo = true;
  });
  return boton;
}

/**
 * @param {EstadoDelCartel} estado
 * @param {FilaDeNiveles} fila
 * @param {RotulosDelCartel} rotulos
 */
function filaDeNiveles(estado, { etiqueta, niveles: cuenta, ocupaciones }, rotulos) {
  const total = cuenta.reduce((suma, n) => suma + n, 0) || 1;
  const barra = crear('span', { className: 'dg-g-niveles-barra' });
  cuenta.forEach((n, i) => {
    if (n <= 0) {
      return;
    }
    const nivel = i + 1;
    const nombres = ocupaciones.filter((o) => o.nivel === nivel);
    barra.append(botonDelTramo(estado, { etiqueta, nivel, n, total, nombres }, rotulos));
  });
  barra.addEventListener('pointerleave', (evento) => {
    if (evento.pointerType === 'mouse' && !estado.fijo) {
      cerrar(estado);
    }
  });
  return crear('div', { className: 'dg-g-fila' }, conTexto('span', { className: 'dg-g-etiqueta' }, etiqueta), barra);
}

/** @param {EstadoDelCartel} estado */
function cerrarDesdeFuera(estado) {
  const { caja } = estado;
  caja.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && estado.abierto) {
      const boton = estado.abierto;
      cerrar(estado);
      boton.focus();
    }
  });
  caja.addEventListener('focusout', (evento) => {
    if (!(evento.relatedTarget instanceof Node && caja.contains(evento.relatedTarget))) {
      cerrar(estado);
    }
  });
  document.addEventListener('pointerdown', (evento) => {
    if (estado.abierto && !(evento.target instanceof Node && caja.contains(evento.target))) {
      cerrar(estado);
    }
  });
}

/**
 * @param {FilaDeNiveles[]} filas
 * @param {{menos: Parte, mas: Parte, nota: Parte, nombre?: Parte, cartel: RotulosDelCartel}} rotulos
 */
export function niveles(filas, { menos, mas, nota, nombre, cartel: rotulos }) {
  const caja = lienzo('dg-g-niveles', nombre);
  const estado = cartelDe(caja);
  caja.append(escalaDeNiveles(menos, mas, nota));
  for (const fila of filas) {
    caja.append(filaDeNiveles(estado, fila, rotulos));
  }
  cerrarDesdeFuera(estado);
  caja.append(estado.cartel);
  return caja;
}
