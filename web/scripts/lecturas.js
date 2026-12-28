import {
  actualizarBoton,
  cerrar,
  conectarDesplegables,
  elegida,
  filtra,
  leerDesplegable,
  ponerCuentas,
} from './desplegable-con-recuento.js';
import { crear, PaginaIncompleta } from './dom.js';
import './sitio.js';
import { iniciarEnlacesBiblioteca } from './enlaces-biblioteca.js';
import { escribir, escribirAtributo } from './idioma.js';
import { marcarPasos, pasoDePagina } from './pasos-de-pagina.js';
import { traducible } from './textos.js';

const CLAVE_CUENTA = 'biblioteca.cuenta';
const CLAVE_PAGINA = 'biblioteca.pagina';
export const POR_PAGINA = 6;
const OTRA_PAGINA = 'data-otra-pagina';
const CLAVE_RECUENTO = 'biblioteca.recuento';
const CLAVE_RECUENTO_PARCIAL = 'biblioteca.recuento-parcial';
const TODO = 'todo';
const CLASE_SEGMENTO_ACTUAL = 'etapa--actual';

/**
 * @typedef {{ bloque: HTMLElement, lecturas: HTMLElement[], cuenta: HTMLElement | null, paginas: HTMLElement | null,
 *   lista: HTMLElement | null, pagina: number }} Segmento
 */

/** @import { Desplegable } from './desplegable-con-recuento.js' */

/**
 * @param {ParentNode} raiz
 * @param {string} selector
 * @returns {HTMLElement[]}
 */
function elementos(raiz, selector) {
  return [...raiz.querySelectorAll(selector)].filter((elemento) => elemento instanceof HTMLElement);
}

/**
 * @typedef {{ desplegables: Desplegable[], segmentos: Segmento[], recuento: HTMLElement, quitar: HTMLElement,
 *   conFlechas: boolean, visible: Segmento | null }} Barra
 */

/**
 * @param {number} total
 * @param {number} [porPagina]
 * @returns {[number, number][]}
 */
export function repartir(total, porPagina = POR_PAGINA) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const base = Math.floor(total / paginas);
  const conUnaMas = total % paginas;
  /** @type {[number, number][]} */
  const reparto = [];
  let desde = 0;
  for (let pagina = 0; pagina < paginas; pagina += 1) {
    const hasta = desde + base + (pagina < conUnaMas ? 1 : 0);
    reparto.push([desde, hasta]);
    desde = hasta;
  }
  return reparto;
}

/**
 * @param {HTMLElement} lectura
 * @param {Desplegable[]} desplegables
 * @param {Desplegable | null} [salvo]
 */
function encaja(lectura, desplegables, salvo = null) {
  return desplegables.every((desplegable) => {
    const valor = elegida(desplegable)?.radio.value ?? TODO;
    return desplegable === salvo || valor === TODO || lectura.dataset[desplegable.filtro] === valor;
  });
}

/**
 * @param {HTMLElement} elemento
 * @param {string} nombre
 * @param {boolean} puesto
 */
function marcar(elemento, nombre, puesto) {
  if (puesto) {
    elemento.setAttribute(nombre, '');
  } else {
    elemento.removeAttribute(nombre);
  }
}

/**
 * @param {HTMLFormElement} formulario
 * @returns {Barra}
 */
function leerBarra(formulario) {
  const desplegables = elementos(formulario, '[data-desplegable]').map(leerDesplegable);
  const [recuento] = elementos(formulario, '[data-recuento]');
  const [quitar] = elementos(formulario, '[data-quitar]');
  if (desplegables.length === 0 || !recuento || !quitar) {
    throw new PaginaIncompleta(
      'Los filtros de la Biblioteca necesitan sus desplegables, su recuento y «Quitar filtros»',
    );
  }
  const segmentos = elementos(document, '.lecturas-bloque').map((bloque) => {
    const [cuenta = null] = elementos(bloque, '[data-cuenta]');
    const [paginas = null] = elementos(bloque, '[data-paginas]');
    const [lista = null] = paginas ? elementos(paginas, 'ol') : [];
    return { bloque, lecturas: elementos(bloque, '[data-filtrable]'), cuenta, paginas, lista, pagina: 0 };
  });
  return { desplegables, segmentos, recuento, quitar, conFlechas: false, visible: null };
}

/** @param {Barra} barra */
function actualizarBotones({ desplegables, quitar }) {
  for (const desplegable of desplegables) {
    actualizarBoton(desplegable);
  }
  quitar.hidden = !desplegables.some(filtra);
}

/**
 * @param {Desplegable} desplegable
 * @param {Desplegable[]} desplegables
 * @param {HTMLElement[]} lecturas
 */
function contarOpciones(desplegable, desplegables, lecturas) {
  const delResto = lecturas.filter((lectura) => encaja(lectura, desplegables, desplegable));
  const cuentas = new Map(
    desplegable.opciones.map(({ radio }) => [
      radio.value,
      delResto.filter((lectura) => radio.value === TODO || lectura.dataset[desplegable.filtro] === radio.value).length,
    ]),
  );
  ponerCuentas(desplegable, cuentas, (numero) => `(${numero})`);
}

/** @param {Barra} barra */
function segmentoVisible({ segmentos }) {
  return segmentos.find(({ bloque }) => bloque.classList.contains(CLASE_SEGMENTO_ACTUAL)) ?? null;
}

/**
 * @param {Barra} barra
 */
function actualizarCuentas(barra) {
  const { desplegables, segmentos, recuento } = barra;
  const visible = segmentoVisible(barra);
  const lecturas = (visible ? [visible] : segmentos).flatMap((segmento) => segmento.lecturas);
  for (const desplegable of desplegables) {
    contarOpciones(desplegable, desplegables, lecturas);
  }
  const vistas = lecturas.filter((lectura) => !lectura.hidden).length;
  const total = lecturas.length;
  escribir(
    recuento,
    vistas === total ? traducible(CLAVE_RECUENTO, { total }) : traducible(CLAVE_RECUENTO_PARCIAL, { vistas, total }),
  );
}

/** @param {Segmento} segmento */
function filtradas({ lecturas }) {
  return lecturas.filter((lectura) => !lectura.hidden);
}

/**
 * @param {Segmento} segmento
 * @param {number} pagina
 * @param {number} total
 */
function botonDePagina(segmento, pagina, total) {
  const boton = crear('button', { type: 'button', className: 'lecturas-pagina', textContent: String(pagina + 1) });
  escribirAtributo(boton, 'aria-label', traducible(CLAVE_PAGINA, { numero: pagina + 1, total }));
  boton.addEventListener('click', () => irAPagina(segmento, pagina));
  return crear('li', {}, boton);
}

/**
 * @param {Segmento} segmento
 */
function marcarActual({ lista, pagina }) {
  const numeros = lista ? elementos(lista, 'button.lecturas-pagina') : [];
  for (const [posicion, boton] of numeros.entries()) {
    if (posicion === pagina) {
      boton.setAttribute('aria-current', 'page');
    } else {
      boton.removeAttribute('aria-current');
    }
  }
  if (lista) {
    marcarPasos(lista, pagina, numeros.length, numeros[pagina] ?? null);
  }
}

/**
 * @param {Segmento} segmento
 */
function paginar(segmento) {
  const vistas = filtradas(segmento);
  const reparto = repartir(vistas.length);
  segmento.pagina = Math.min(Math.max(segmento.pagina, 0), reparto.length - 1);
  const [desde, hasta] = reparto[segmento.pagina] ?? [0, vistas.length];
  for (const lectura of segmento.lecturas) {
    marcar(lectura, OTRA_PAGINA, false);
  }
  for (const [posicion, lectura] of vistas.entries()) {
    marcar(lectura, OTRA_PAGINA, posicion < desde || posicion >= hasta);
  }
  const { paginas, lista } = segmento;
  if (!paginas || !lista) {
    return;
  }
  const botones = reparto.length < 2 ? 0 : reparto.length;
  paginas.hidden = botones === 0;
  if (elementos(lista, 'button.lecturas-pagina').length !== botones) {
    const numeros = reparto.slice(0, botones).map((_, pagina) => botonDePagina(segmento, pagina, botones));
    lista.replaceChildren(
      ...(botones
        ? [
            pasoDePagina('anterior', 'lecturas-paso', () => irAPagina(segmento, segmento.pagina - 1)),
            ...numeros,
            pasoDePagina('siguiente', 'lecturas-paso', () => irAPagina(segmento, segmento.pagina + 1)),
          ]
        : []),
    );
  }
  marcarActual(segmento);
}

/**
 * @param {Segmento} segmento
 * @param {number} pagina
 */
function irAPagina(segmento, pagina) {
  const total = repartir(filtradas(segmento).length).length;
  if (pagina === segmento.pagina || pagina < 0 || pagina >= total) {
    return;
  }
  const { paginas, cuenta } = segmento;
  const antes = paginas?.getBoundingClientRect().top;
  segmento.pagina = pagina;
  paginar(segmento);
  const despues = paginas?.getBoundingClientRect().top;
  if (antes !== undefined && despues !== undefined && despues !== antes) {
    window.scrollBy({ top: despues - antes, behavior: 'instant' });
  }
  if (cuenta) {
    const total = repartir(filtradas(segmento).length).length;
    escribir(cuenta, traducible(CLAVE_PAGINA, { numero: pagina + 1, total }));
  }
}

/**
 * @param {Barra} barra
 */
function seguirAlFragmento(barra) {
  const literal = location.hash.replace(/^#/, '');
  let descifrado = literal;
  try {
    descifrado = decodeURIComponent(literal);
  } catch {}
  const destino = literal ? (document.getElementById(literal) ?? document.getElementById(descifrado)) : null;
  if (!destino) {
    return;
  }
  for (const segmento of barra.segmentos) {
    const posicion = filtradas(segmento).findIndex((lectura) => lectura.contains(destino));
    const pagina = repartir(filtradas(segmento).length).findIndex(([, hasta]) => posicion < hasta);
    if (posicion !== -1 && pagina !== segmento.pagina) {
      segmento.pagina = pagina;
      paginar(segmento);
      destino.scrollIntoView({ block: 'start' });
    }
  }
}

/**
 * @param {Barra} barra
 */
function aplicar(barra) {
  for (const segmento of barra.segmentos) {
    const { lecturas, cuenta } = segmento;
    for (const lectura of lecturas) {
      lectura.hidden = !encaja(lectura, barra.desplegables);
    }
    if (cuenta) {
      escribir(cuenta, traducible(CLAVE_CUENTA, { vistas: filtradas(segmento).length, total: lecturas.length }));
    }
    segmento.pagina = 0;
    paginar(segmento);
  }
  actualizarBotones(barra);
  actualizarCuentas(barra);
}

/**
 * @param {Barra} barra
 */
function alCambiarDeSegmento(barra) {
  const visible = segmentoVisible(barra);
  if (visible !== barra.visible) {
    barra.visible = visible;
    for (const segmento of barra.segmentos) {
      segmento.pagina = 0;
      paginar(segmento);
    }
    seguirAlFragmento(barra);
  }
  actualizarCuentas(barra);
}

/**
 * @param {Barra} barra
 */
function quitarFiltros(barra) {
  for (const desplegable of barra.desplegables) {
    for (const { radio } of desplegable.opciones) {
      radio.checked = radio.value === TODO;
    }
    cerrar(barra, desplegable);
  }
  aplicar(barra);
  barra.desplegables[0]?.boton.focus();
}

/** @param {HTMLFormElement} formulario */
function iniciarFiltros(formulario) {
  const barra = leerBarra(formulario);
  conectarDesplegables(barra, formulario, () => aplicar(barra));
  barra.quitar.addEventListener('click', () => quitarFiltros(barra));
  formulario.addEventListener('submit', (evento) => evento.preventDefault());
  const cambioDeSegmento = new MutationObserver(() => alCambiarDeSegmento(barra));
  for (const { bloque } of barra.segmentos) {
    cambioDeSegmento.observe(bloque, { attributes: true, attributeFilter: ['class'] });
  }
  window.addEventListener('hashchange', () => seguirAlFragmento(barra));
  formulario.hidden = false;
  barra.visible = segmentoVisible(barra);
  aplicar(barra);
  seguirAlFragmento(barra);
}

iniciarEnlacesBiblioteca();

const formulario = document.querySelector('form[data-filtros]');
if (formulario instanceof HTMLFormElement) {
  iniciarFiltros(formulario);
}
