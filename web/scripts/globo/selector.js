import { bandera } from '../datos-globales/graficos.js';
import { crear } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { textoBuscable } from '../texto-buscable.js';
import { conVersiones, idiomaActual, traducible } from '../textos.js';

const ID_DEL_CAMPO = 'globo-buscador';
const ID_DE_LA_LISTA = 'globo-paises';
const ID_DEL_AVISO = 'globo-paises-ninguno';
const SVG = 'http://www.w3.org/2000/svg';

/**
 * @typedef {Object} Selector
 * @property {HTMLDivElement} raiz
 * @property {HTMLInputElement} campo
 * @property {HTMLButtonElement} boton
 * @property {HTMLUListElement} lista
 * @property {HTMLParagraphElement} ninguno
 * @property {import('../datos-globales/datos.js').Territorio[]} territorios
 * @property {import('../datos-globales/datos.js').Territorio | null} elegido
 * @property {HTMLLIElement | null} activa
 */

const LETRA_O_CIFRA = /[\p{L}\p{N}]/u;

/**
 * @param {string} nombre
 * @param {string} buscado
 */
function empiezaUnaPalabra(nombre, buscado) {
  for (let i = nombre.indexOf(buscado); i !== -1; i = nombre.indexOf(buscado, i + 1)) {
    if (i === 0 || !LETRA_O_CIFRA.test(nombre.charAt(i - 1))) {
      return true;
    }
  }
  return false;
}

/** @param {import('../datos-globales/datos.js').Territorio} territorio */
function nombreEnLaPagina(territorio) {
  return territorio.nombre[idiomaActual()];
}

function flecha() {
  const dibujo = document.createElementNS(SVG, 'svg');
  dibujo.setAttribute('viewBox', '0 0 16 16');
  dibujo.setAttribute('aria-hidden', 'true');
  dibujo.setAttribute('focusable', 'false');
  const trazo = document.createElementNS(SVG, 'path');
  trazo.setAttribute('d', 'm3 6 5 5 5-5');
  dibujo.append(trazo);
  return dibujo;
}

/** @param {Selector} selector @returns {HTMLLIElement[]} */
function opcionesDe({ lista }) {
  return /** @type {HTMLLIElement[]} */ ([...lista.children]);
}

/** @param {Selector} selector */
function opcionElegida(selector) {
  return opcionesDe(selector).find((opcion) => opcion.getAttribute('aria-selected') === 'true') ?? null;
}

/**
 * @param {Selector} selector
 * @param {HTMLLIElement} opcion
 * @param {'inicio' | 'centro' | 'visible'} modo
 */
function colocar({ lista }, opcion, modo) {
  const arriba = opcion.offsetTop;
  const abajo = arriba + opcion.offsetHeight;
  if (modo === 'inicio') {
    lista.scrollTop = arriba;
  } else if (modo === 'centro') {
    lista.scrollTop = arriba - (lista.clientHeight - opcion.offsetHeight) / 2;
  } else if (arriba < lista.scrollTop) {
    lista.scrollTop = arriba;
  } else if (abajo > lista.scrollTop + lista.clientHeight) {
    lista.scrollTop = abajo - lista.clientHeight;
  }
}

/**
 * @param {Selector} selector
 * @param {HTMLLIElement | null} opcion
 * @param {'inicio' | 'centro' | 'visible'} [modo]
 */
function activar(selector, opcion, modo = 'visible') {
  if (selector.activa) {
    selector.activa.dataset.activa = 'false';
  }
  selector.activa = opcion;
  if (!opcion) {
    selector.campo.removeAttribute('aria-activedescendant');
    return;
  }
  opcion.dataset.activa = 'true';
  selector.campo.setAttribute('aria-activedescendant', opcion.id);
  colocar(selector, opcion, modo);
}

/** @param {Selector} selector @param {boolean} abierta */
function mostrar(selector, abierta) {
  selector.lista.hidden = !abierta;
  selector.campo.setAttribute('aria-expanded', String(abierta));
  selector.boton.setAttribute('aria-expanded', String(abierta));
  if (!abierta) {
    activar(selector, null);
  }
}

/** @param {Selector} selector */
function buscadoEn({ campo }) {
  return textoBuscable(campo.value.trim());
}

/**
 * @param {Selector} selector
 * @returns {HTMLLIElement | null}
 */
function primeraCoincidencia(selector) {
  const buscado = buscadoEn(selector);
  if (buscado === '') {
    return null;
  }
  const opciones = opcionesDe(selector);
  const nombre = (/** @type {HTMLLIElement} */ opcion) => opcion.dataset.busqueda ?? '';
  return (
    opciones.find((opcion) => nombre(opcion) === buscado) ??
    opciones.find((opcion) => empiezaUnaPalabra(nombre(opcion), buscado)) ??
    opciones.find((opcion) => nombre(opcion).includes(buscado)) ??
    null
  );
}

/** @param {Selector} selector @param {boolean} hay */
function avisarSinCoincidencias({ campo, ninguno }, hay) {
  ninguno.hidden = !hay;
  if (hay) {
    campo.setAttribute('aria-describedby', ninguno.id);
  } else {
    campo.removeAttribute('aria-describedby');
  }
}

/**
 * @param {Selector} selector
 * @returns {HTMLLIElement | null}
 */
function colocarLista(selector) {
  const escrito = buscadoEn(selector) !== '';
  const destino = escrito ? primeraCoincidencia(selector) : opcionElegida(selector);
  avisarSinCoincidencias(selector, escrito && !destino);
  if (destino) {
    colocar(selector, destino, destino === opcionElegida(selector) ? 'centro' : 'inicio');
  } else {
    selector.lista.scrollTop = 0;
  }
  return destino;
}

/**
 * @param {Selector} selector
 * @param {1 | -1} paso
 */
function mover(selector, paso) {
  const opciones = opcionesDe(selector);
  const desde = selector.activa ?? opcionElegida(selector);
  const actual = desde ? opciones.indexOf(desde) : -1;
  let siguiente = actual + paso;
  if (actual === -1) {
    siguiente = paso === 1 ? 0 : opciones.length - 1;
  }
  activar(selector, opciones[Math.min(opciones.length - 1, Math.max(0, siguiente))] ?? null);
}

/** @param {Selector} selector */
function escribirElegido(selector) {
  selector.campo.value = selector.elegido ? nombreEnLaPagina(selector.elegido) : '';
}

/**
 * @returns {Selector}
 */
export function crearSelector() {
  const campo = crear('input', { type: 'text', id: ID_DEL_CAMPO, autocomplete: 'off', spellcheck: false });
  for (const [nombre, valor] of /** @type {const} */ ([
    ['role', 'combobox'],
    ['aria-autocomplete', 'list'],
    ['aria-expanded', 'false'],
    ['aria-controls', ID_DE_LA_LISTA],
    ['autocapitalize', 'off'],
  ])) {
    campo.setAttribute(nombre, valor);
  }
  const boton = crear('button', { type: 'button', className: 'globo-selector-abrir', tabIndex: -1 }, flecha());
  boton.setAttribute('aria-controls', ID_DE_LA_LISTA);
  boton.setAttribute('aria-expanded', 'false');
  escribirAtributo(boton, 'aria-label', traducible('globo.selector.abrir'));
  const lista = crear('ul', { id: ID_DE_LA_LISTA, className: 'globo-selector-lista', hidden: true, tabIndex: -1 });
  lista.setAttribute('role', 'listbox');
  escribirAtributo(lista, 'aria-label', traducible('globo.selector.lista'));
  const ninguno = escribir(
    crear('p', { id: ID_DEL_AVISO, className: 'globo-selector-ninguno', hidden: true }),
    traducible('globo.selector.ninguno'),
  );
  const etiqueta = escribir(crear('label', { htmlFor: ID_DEL_CAMPO }), traducible('globo.buscar'));
  const raiz = crear(
    'div',
    { className: 'globo-selector' },
    etiqueta,
    crear(
      'div',
      { className: 'globo-selector-campo' },
      crear('div', { className: 'globo-selector-entrada' }, campo, boton),
      ninguno,
      lista,
    ),
  );
  return { raiz, campo, boton, lista, ninguno, territorios: [], elegido: null, activa: null };
}

/**
 * @param {Selector} selector
 * @param {import('../datos-globales/datos.js').Territorio[]} territorios
 * @param {import('../datos-globales/datos.js').Territorio | null} elegido
 */
export function pintarOpciones(selector, territorios, elegido) {
  selector.territorios = territorios;
  selector.elegido = elegido;
  const opciones = territorios.map((territorio) => {
    const opcion = crear('li', { id: `globo-pais-${territorio.codigo}`, className: 'globo-selector-opcion' });
    opcion.setAttribute('role', 'option');
    opcion.setAttribute('aria-selected', String(territorio.codigo === elegido?.codigo));
    opcion.dataset.activa = 'false';
    opcion.dataset.territorio = territorio.codigo;
    opcion.dataset.busqueda = textoBuscable(nombreEnLaPagina(territorio));
    const imagen = bandera(territorio.codigo, { delJuego: true });
    const hueco = crear('span', { className: 'globo-selector-bandera' }, ...(imagen ? [imagen] : []));
    hueco.setAttribute('aria-hidden', 'true');
    const nombre = escribir(crear('span'), conVersiones(territorio.nombre));
    const nota =
      territorio.tipo === 'region'
        ? escribir(crear('span', { className: 'globo-selector-nota' }), traducible('globo.selector.region'))
        : null;
    opcion.append(hueco, nota ? crear('span', {}, nombre, ' ', nota) : nombre);
    return opcion;
  });
  selector.lista.replaceChildren(...opciones);
  selector.activa = null;
  mostrar(selector, false);
  escribirElegido(selector);
  avisarSinCoincidencias(selector, false);
}

/**
 * @param {Selector} selector
 * @returns {HTMLLIElement | null}
 */
function abrir(selector) {
  mostrar(selector, true);
  return colocarLista(selector);
}

/**
 * @param {Selector} selector
 * @param {Element | null | undefined} opcion
 * @param {(territorio: import('../datos-globales/datos.js').Territorio) => void} alElegir
 */
function elegirOpcion(selector, opcion, alElegir) {
  const territorio = selector.territorios.find(
    ({ codigo }) => codigo === /** @type {HTMLElement | undefined} */ (opcion)?.dataset.territorio,
  );
  if (!territorio) {
    return;
  }
  selector.elegido = territorio;
  for (const una of opcionesDe(selector)) {
    una.setAttribute('aria-selected', String(una === opcion));
  }
  mostrar(selector, false);
  escribirElegido(selector);
  avisarSinCoincidencias(selector, false);
  alElegir(territorio);
}

/**
 * @param {Selector} selector
 * @param {KeyboardEvent} evento
 * @returns {boolean}
 */
function alPulsarFlecha(selector, evento) {
  if (!selector.lista.hidden) {
    if (!evento.altKey) {
      mover(selector, evento.key === 'ArrowDown' ? 1 : -1);
    }
    return true;
  }
  const destino = abrir(selector);
  if (evento.altKey) {
    return true;
  }
  if (destino) {
    activar(selector, destino);
  } else {
    mover(selector, evento.key === 'ArrowDown' ? 1 : -1);
  }
  return true;
}

/**
 * @param {Selector} selector
 * @param {KeyboardEvent} _evento
 * @param {Parameters<typeof elegirOpcion>[2]} alElegir
 * @returns {boolean}
 */
function alPulsarIntro(selector, _evento, alElegir) {
  if (selector.lista.hidden || !selector.activa) {
    return false;
  }
  elegirOpcion(selector, selector.activa, alElegir);
  return true;
}

/**
 * @param {Selector} selector
 * @returns {boolean}
 */
function alPulsarEscape(selector) {
  if (!selector.lista.hidden) {
    mostrar(selector, false);
  } else if (selector.campo.value !== '') {
    selector.campo.value = '';
    avisarSinCoincidencias(selector, false);
  } else {
    return false;
  }
  return true;
}

const TECLAS = Object.freeze({
  ArrowDown: alPulsarFlecha,
  ArrowUp: alPulsarFlecha,
  Enter: alPulsarIntro,
  Escape: alPulsarEscape,
});

/**
 * @param {Selector} selector
 * @param {{ alElegir: Parameters<typeof elegirOpcion>[2], alNoHaber: () => void }} acciones
 * @param {AbortSignal} signal
 */
export function escucharSelector(selector, { alElegir, alNoHaber }, signal) {
  const alEscribir = () => {
    mostrar(selector, true);
    const destino = colocarLista(selector);
    activar(selector, buscadoEn(selector) === '' ? null : destino);
    if (!selector.ninguno.hidden) {
      alNoHaber();
    }
  };
  const alTeclear = (/** @type {KeyboardEvent} */ evento) => {
    const usar = Object.hasOwn(TECLAS, evento.key) ? TECLAS[/** @type {keyof typeof TECLAS} */ (evento.key)] : null;
    if (!usar?.(selector, evento, alElegir)) {
      return;
    }
    evento.preventDefault();
    evento.stopPropagation();
  };
  const alPulsarBoton = () => {
    if (selector.lista.hidden) {
      abrir(selector);
    } else {
      mostrar(selector, false);
    }
    selector.campo.focus();
  };
  selector.campo.addEventListener('input', alEscribir, { signal });
  selector.campo.addEventListener('keydown', alTeclear, { signal });
  selector.boton.addEventListener('click', alPulsarBoton, { signal });
  selector.lista.addEventListener('pointerdown', (evento) => evento.preventDefault(), { signal });
  selector.lista.addEventListener(
    'click',
    (evento) => elegirOpcion(selector, /** @type {Element} */ (evento.target).closest?.('li'), alElegir),
    { signal },
  );
  selector.raiz.addEventListener(
    'focusout',
    (evento) => {
      if (!selector.raiz.contains(/** @type {Node | null} */ (evento.relatedTarget))) {
        mostrar(selector, false);
      }
    },
    { signal },
  );
}
