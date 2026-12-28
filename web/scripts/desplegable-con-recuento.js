import { PaginaIncompleta } from './dom.js';
import { escribir } from './idioma.js';
import { traducible } from './textos.js';

const TODO = 'todo';
const TECLAS_DE_FLECHA = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
/**
 * @typedef {{ radio: HTMLInputElement, etiqueta: HTMLElement | null, texto: HTMLElement | null,
 *   cuenta: HTMLElement | null }} Opcion
 */
/**
 * @typedef {{ filtro: string, raiz: HTMLElement, boton: HTMLElement, valor: HTMLElement | null, panel: HTMLElement,
 *   opciones: Opcion[] }} Desplegable
 */
/** @typedef {{ desplegables: Desplegable[], conFlechas: boolean }} ControlDesplegables */
/** @param {ParentNode} raiz @param {string} selector @returns {HTMLElement[]} */
function elementos(raiz, selector) {
  return [...raiz.querySelectorAll(selector)].filter((elemento) => elemento instanceof HTMLElement);
}

/**
 * @param {HTMLElement} raiz
 * @returns {Desplegable}
 */
export function leerDesplegable(raiz) {
  const [boton] = elementos(raiz, '[data-desplegable-boton]');
  const [panel] = elementos(raiz, '[data-desplegable-panel]');
  const radios = [...raiz.querySelectorAll('input[type="radio"]')].filter((radio) => radio instanceof HTMLInputElement);
  const filtros = new Set(radios.map((radio) => radio.getAttribute('name') ?? ''));
  const [filtro = ''] = filtros;
  if (!boton || !panel || filtros.size !== 1 || filtro === '') {
    throw new PaginaIncompleta('Un desplegable necesita su botón, su panel y un grupo de opciones');
  }
  const [valor = null] = elementos(boton, '[data-valor]');
  const opciones = radios.map((radio) => {
    const etiqueta = radio.closest('label');
    const [texto = null] = etiqueta ? elementos(etiqueta, '[data-opcion]') : [];
    const [cuenta = null] = etiqueta ? elementos(etiqueta, '[data-n]') : [];
    return { radio, etiqueta, texto, cuenta };
  });
  return { filtro, raiz, boton, valor, panel, opciones };
}

/** @param {Desplegable} desplegable */
export function elegida({ opciones }) {
  return opciones.find(({ radio }) => radio.checked) ?? opciones.find(({ radio }) => radio.value === TODO);
}

/** @param {Desplegable} desplegable */
export function filtra(desplegable) {
  const opcion = elegida(desplegable);
  return opcion !== undefined && opcion.radio.value !== TODO;
}

/**
 * @param {HTMLElement} destino
 * @param {HTMLElement} texto
 */
function copiarTexto(destino, texto) {
  const clave = texto.dataset.texto;
  escribir(destino, clave ? traducible(clave) : (texto.textContent ?? ''));
}

/** @param {ControlDesplegables} barra @param {Desplegable} desplegable @param {boolean} [devolverFoco] */
export function cerrar(barra, desplegable, devolverFoco = false) {
  barra.conFlechas = false;
  desplegable.panel.hidden = true;
  desplegable.boton.setAttribute('aria-expanded', 'false');
  if (devolverFoco) {
    desplegable.boton.focus();
  }
}

/** @param {ControlDesplegables} barra @param {Desplegable} desplegable */
function abrir(barra, desplegable) {
  for (const otro of barra.desplegables) {
    if (otro !== desplegable) {
      cerrar(barra, otro);
    }
  }
  barra.conFlechas = false;
  desplegable.panel.hidden = false;
  desplegable.boton.setAttribute('aria-expanded', 'true');
}

/**
 * @param {ControlDesplegables} barra
 * @param {Desplegable} desplegable
 * @param {KeyboardEvent} evento
 */
function pulsarTecla(barra, desplegable, evento) {
  if (desplegable.panel.hidden) {
    return;
  }
  if (evento.key === 'Escape' || (evento.key === 'Enter' && evento.target !== desplegable.boton)) {
    evento.preventDefault();
    cerrar(barra, desplegable, true);
  } else {
    barra.conFlechas = TECLAS_DE_FLECHA.has(evento.key);
  }
}

/**
 * @param {ControlDesplegables} barra
 * @param {Desplegable} desplegable
 */
function conectarDesplegable(barra, desplegable) {
  const { raiz, boton, panel } = desplegable;
  boton.addEventListener('click', () => (panel.hidden ? abrir(barra, desplegable) : cerrar(barra, desplegable)));
  raiz.addEventListener('keydown', (evento) => pulsarTecla(barra, desplegable, evento));
  raiz.addEventListener('pointerdown', () => {
    barra.conFlechas = false;
  });
  raiz.addEventListener('focusout', (evento) => {
    const destino = evento.relatedTarget;
    if (!panel.hidden && destino instanceof Node && !raiz.contains(destino)) {
      cerrar(barra, desplegable);
    }
  });
}

/**
 * @param {Desplegable} desplegable
 */
export function actualizarBoton(desplegable) {
  const texto = elegida(desplegable)?.texto;
  if (desplegable.valor && texto) {
    copiarTexto(desplegable.valor, texto);
  }
  if (filtra(desplegable)) {
    desplegable.boton.setAttribute('data-activo', '');
  } else {
    desplegable.boton.removeAttribute('data-activo');
  }
}
/**
 * @param {Desplegable} desplegable
 * @param {ReadonlyMap<string, number>} cuentas
 * @param {(numero:number)=>string} [formatear]
 */
export function ponerCuentas(desplegable, cuentas, formatear = String) {
  for (const { radio, etiqueta, cuenta } of desplegable.opciones) {
    const numero = cuentas.get(radio.value) ?? 0;
    if (cuenta) {
      cuenta.textContent = formatear(numero);
    }
    if (etiqueta) {
      if (numero === 0) {
        etiqueta.setAttribute('data-vacia', '');
      } else {
        etiqueta.removeAttribute('data-vacia');
      }
    }
  }
}
/**
 * @param {ControlDesplegables} control
 * @param {HTMLElement} contenedor
 * @param {()=>void} alCambiar
 */
export function conectarDesplegables(control, contenedor, alCambiar) {
  for (const desplegable of control.desplegables) {
    conectarDesplegable(control, desplegable);
  }
  document.addEventListener('click', (evento) => {
    for (const desplegable of control.desplegables) {
      const dentro = evento.target instanceof Node && desplegable.raiz.contains(evento.target);
      if (!(desplegable.panel.hidden || dentro)) {
        cerrar(control, desplegable);
      }
    }
  });
  contenedor.addEventListener('change', (evento) => {
    alCambiar();
    const origen = control.desplegables.find(({ opciones }) => opciones.some(({ radio }) => radio === evento.target));
    if (origen && !control.conFlechas) {
      cerrar(control, origen, true);
    }
  });
}
