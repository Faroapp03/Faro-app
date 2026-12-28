import { crear, porId } from '../dom.js';
import { escribir } from '../idioma.js';
import { texto, traducible } from '../textos.js';
import { anadirAlBorrador } from './compositor.js';
import { PASO_RELATO, PASO_TAREAS } from './navegacion.js';

const PUNTOS_SUSPENSIVOS = /…$/;
const COMIENZOS_DEL_RELATO = 3;
const COMIENZOS_DE_TAREAS = 4;
const TIEMPO_EJEMPLO = { inicio: 420, letra: 43, pulsar: 580, confirmacion: 800 };
/** @type {ReturnType<typeof setTimeout> | undefined} */
let avance;
/**
 * @param {string} nombre
 * @param {number} cantidad
 */
function comienzosDe(nombre, cantidad) {
  return {
    descripcion: traducible(`recorrido.ayudas.${nombre}.descripcion`),
    opciones: Array.from({ length: cantidad }, (_, i) => `recorrido.ayudas.${nombre}.${i + 1}`),
  };
}
/**
 * @type {Readonly<Record<number, ReturnType<typeof comienzosDe>>>}
 */
const COMIENZOS = Object.freeze({
  [PASO_RELATO]: comienzosDe('relato', COMIENZOS_DEL_RELATO),
  [PASO_TAREAS]: comienzosDe('tareas', COMIENZOS_DE_TAREAS),
});

function panel() {
  return porId('rc-ayudas');
}
function boton() {
  return porId('abrir-ayudas');
}

function ocultarEjemplo() {
  clearTimeout(avance);
  porId('rc-ayudas-demostracion').hidden = true;
}

/** @param {boolean} enfocarPrimero */
function mostrarOpciones(enfocarPrimero) {
  ocultarEjemplo();
  porId('rc-ayudas-eleccion').hidden = false;
  if (enfocarPrimero) {
    porId('rc-ayudas-opciones').querySelector('button')?.focus({ preventScroll: true });
  }
}

/** @param {string} comienzo */
function mostrarEjemplo(comienzo) {
  const ejemplo = porId('rc-ayudas-demostracion');
  const salta = porId('saltar-ayudas');
  const final = porId('rc-ayudas-ejemplo-texto');
  const letras = Array.from(texto('recorrido.ayudas.ejemplo.final'));
  let escritas = 0;
  porId('rc-ayudas-ejemplo-inicio').textContent = texto(comienzo).replace(PUNTOS_SUSPENSIVOS, ' ');
  final.textContent = '';
  ejemplo.dataset.estado = 'escribiendo';
  ejemplo.hidden = false;
  salta.focus({ preventScroll: true });

  function escribirLetra() {
    if (escritas < letras.length) {
      escritas += 1;
      final.textContent = letras.slice(0, escritas).join('');
      avance = setTimeout(escribirLetra, TIEMPO_EJEMPLO.letra);
      return;
    }
    ejemplo.dataset.estado = 'pulsar';
    avance = setTimeout(() => {
      ejemplo.dataset.estado = 'enviado';
      avance = setTimeout(() => mostrarOpciones(document.activeElement === salta), TIEMPO_EJEMPLO.confirmacion);
    }, TIEMPO_EJEMPLO.pulsar);
  }

  avance = setTimeout(escribirLetra, TIEMPO_EJEMPLO.inicio);
}

/**
 * @param {{ devolverFoco?: boolean }} [opciones]
 */
function cerrar({ devolverFoco = false } = {}) {
  ocultarEjemplo();
  panel().hidden = true;
  boton().setAttribute('aria-expanded', 'false');
  if (devolverFoco) {
    boton().focus({ preventScroll: true });
  }
}

/**
 * @param {string} clave
 */
function elegir(clave) {
  cerrar();
  anadirAlBorrador(texto(clave).replace(PUNTOS_SUSPENSIVOS, ' '));
}

function abrir() {
  const paso = Number(document.body.dataset.paso);
  const deEstePaso = COMIENZOS[paso];
  if (!deEstePaso) {
    return;
  }
  escribir(porId('rc-ayudas-descripcion'), deEstePaso.descripcion);
  const botones = deEstePaso.opciones.map((clave) => {
    const opcion = escribir(crear('button', { type: 'button' }), traducible(clave));
    opcion.addEventListener('click', () => elegir(clave));
    return opcion;
  });
  porId('rc-ayudas-opciones').replaceChildren(...botones);
  panel().hidden = false;
  boton().setAttribute('aria-expanded', 'true');
  const [primerComienzo] = deEstePaso.opciones;
  const permiteMovimiento = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false;
  if (paso === PASO_RELATO && primerComienzo && permiteMovimiento) {
    porId('rc-ayudas-eleccion').hidden = true;
    mostrarEjemplo(primerComienzo);
  } else {
    mostrarOpciones(true);
  }
}

/**
 * @param {MouseEvent} evento
 */
function cerrarAlPulsarFuera(evento) {
  const destino = evento.target;
  if (!(destino instanceof Node) || panel().hidden || panel().contains(destino) || boton().contains(destino)) {
    return;
  }
  cerrar();
}

function alternar() {
  if (panel().hidden) {
    abrir();
  } else {
    cerrar();
  }
}

export function iniciarAyudas() {
  boton().addEventListener('click', alternar);
  porId('saltar-ayudas').addEventListener('click', () => mostrarOpciones(true));
  porId('cerrar-ayudas').addEventListener('click', () => cerrar({ devolverFoco: true }));
  panel().addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') {
      cerrar({ devolverFoco: true });
    }
  });
  document.addEventListener('click', cerrarAlPulsarFuera);
  porId('compositor').addEventListener('submit', () => cerrar());
}
