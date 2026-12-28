import './sitio.js';
import { crearResultado } from './desafio-resultado.js';
import { crear, PaginaIncompleta } from './dom.js';
import { escribir } from './idioma.js';
import { traducible } from './textos.js';

const MINIMO_DE_OPCIONES = 2;
const TECLAS = Object.freeze({ a: 0, b: 1, c: 2, 1: 0, 2: 1, 3: 2 });
const CLAVES = Object.freeze({
  progreso: 'entender-ia.desafio.progreso',
  siguiente: 'entender-ia.desafio.siguiente',
  verResultado: 'entender-ia.desafio.ver-resultado',
  correcto: 'entender-ia.desafio.correcto',
  incorrecto: 'entender-ia.desafio.incorrecto',
  marcaCorrecta: 'entender-ia.desafio.marca.correcta',
  marcaIncorrecta: 'entender-ia.desafio.marca.incorrecta',
  marcaTuya: 'entender-ia.desafio.marca.tuya',
});

/**
 * @typedef {{ letra: string, clave: string, porque: string, correcta: boolean }} Opcion
 */
/**
 * @typedef {{ enunciado: string, opciones: Opcion[], repaso: string, repasoTexto: string }} Pregunta
 */
/**
 * @typedef {Object} Piezas
 * @property {HTMLElement} cabecera
 * @property {HTMLElement} progreso
 * @property {HTMLElement} marcador
 * @property {HTMLElement} tramos
 * @property {HTMLFieldSetElement} pregunta
 * @property {HTMLElement} enunciado
 * @property {HTMLElement} opciones
 * @property {HTMLElement} explicacion
 * @property {HTMLButtonElement} siguiente
 * @property {HTMLElement} resultado
 * @property {HTMLButtonElement} repetir
 * @property {(partida: Partida) => void} pintarResultado
 */
/**
 * @typedef {Object} Partida
 * @property {Pregunta[]} preguntas
 * @property {Piezas} piezas
 * @property {number} actual
 * @property {number} aciertos
 * @property {Pregunta[]} falladas
 * @property {boolean[]} resultados
 * @property {Opcion[]} elegidas
 * @property {boolean} respondida
 */

/**
 * @param {Element | null} elemento
 * @param {string} que
 * @returns {string}
 */
function claveDe(elemento, que) {
  const clave = elemento instanceof HTMLElement ? elemento.dataset.texto : undefined;
  if (!clave) {
    throw new PaginaIncompleta(`Al desafío le falta la clave de ${que}`);
  }
  return clave;
}

/**
 * @param {HTMLElement} elemento
 * @param {number} posicion
 * @returns {Pregunta}
 */
export function leerPregunta(elemento, posicion) {
  const numero = posicion + 1;
  const opciones = [...elemento.querySelectorAll('[data-opcion]')].map((opcion) => {
    const letra = opcion instanceof HTMLElement ? (opcion.dataset.opcion ?? '') : '';
    return {
      letra,
      clave: claveDe(opcion, `la opción ${letra} de la pregunta ${numero}`),
      porque: claveDe(
        elemento.querySelector(`[data-porque="${letra}"]`),
        `el porqué ${letra} de la pregunta ${numero}`,
      ),
      correcta: opcion.hasAttribute('data-correcta'),
    };
  });
  const { repaso = '', repasoTexto = '' } = elemento.dataset;
  if (opciones.length < MINIMO_DE_OPCIONES || opciones.filter(({ correcta }) => correcta).length !== 1) {
    throw new PaginaIncompleta(`La pregunta ${numero} del desafío no tiene opciones o una sola correcta`);
  }
  if (!repaso || !repasoTexto) {
    throw new PaginaIncompleta(`La pregunta ${numero} del desafío no dice qué parte repasar`);
  }
  return {
    enunciado: claveDe(elemento.querySelector('[data-enunciado]'), `la pregunta ${numero}`),
    opciones,
    repaso,
    repasoTexto,
  };
}

/**
 * @param {HTMLElement} juego
 * @returns {Piezas}
 */
function crearPiezas(juego) {
  const enunciado = crear('h3', { className: 'desafio-enunciado', tabIndex: -1 });
  const opciones = crear('div', { className: 'desafio-opciones' });
  const pregunta = crear('fieldset', { className: 'desafio-pregunta' }, crear('legend', {}, enunciado), opciones);
  const explicacion = crear('div', { className: 'desafio-explicacion' });
  explicacion.setAttribute('aria-live', 'polite');
  const siguiente = crear('button', { type: 'button', className: 'boton-accion', hidden: true });
  const { elemento: resultado, repetir, pintar: pintarResultado } = crearResultado();
  const progreso = crear('p', { className: 'desafio-progreso' });
  const marcador = crear('p', { className: 'desafio-marcador' });
  const cabecera = crear('div', { className: 'desafio-cabecera' }, progreso, marcador);
  const tramos = crear('div', { className: 'desafio-tramos' });
  for (const adorno of [marcador, tramos]) {
    adorno.setAttribute('aria-hidden', 'true');
  }
  juego.replaceChildren(cabecera, tramos, pregunta, explicacion, siguiente, resultado);
  return {
    cabecera,
    progreso,
    marcador,
    tramos,
    pregunta,
    enunciado,
    opciones,
    explicacion,
    siguiente,
    resultado,
    repetir,
    pintarResultado,
  };
}

/**
 * @param {Partida} partida
 */
function pintarTramos(partida) {
  const { piezas, preguntas, resultados, actual } = partida;
  const estado = (/** @type {number} */ i) => {
    if (i < resultados.length) {
      return resultados[i] ? 'es-acierto' : 'es-fallo';
    }
    return i === actual ? 'es-actual' : '';
  };
  piezas.tramos.replaceChildren(...preguntas.map((_, i) => crear('span', { className: estado(i) })));
  piezas.marcador.replaceChildren(
    crear('span', { className: 'es-acierto', textContent: `✓ ${partida.aciertos}` }),
    crear('span', { className: 'es-fallo', textContent: `✗ ${partida.falladas.length}` }),
  );
}

/**
 * @param {HTMLElement} elemento
 */
function enfocar(elemento) {
  elemento.focus({ preventScroll: true });
  if (typeof elemento.getBoundingClientRect !== 'function') {
    return;
  }
  const { top, bottom } = elemento.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) {
    elemento.scrollIntoView({ block: 'nearest' });
  }
}

const LETRAS = 'abc';

/**
 * @param {Opcion[]} opciones
 * @returns {Opcion[]}
 */
function barajar(opciones) {
  const copia = [...opciones];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const esta = /** @type {Opcion} */ (copia[i]);
    copia[i] = /** @type {Opcion} */ (copia[j]);
    copia[j] = esta;
  }
  return copia;
}

/**
 * @param {Partida} partida
 * @param {Opcion} opcion
 * @param {number} posicion
 * @returns {HTMLButtonElement}
 */
function crearBoton(partida, opcion, posicion) {
  const boton = crear('button', { type: 'button', className: 'desafio-opcion' });
  boton.dataset.opcion = opcion.letra;
  boton.dataset.letra = LETRAS.charAt(posicion);
  boton.append(escribir(crear('span', { className: 'desafio-opcion-texto' }), traducible(opcion.clave)));
  boton.addEventListener('click', () => responder(partida, opcion));
  return boton;
}

/**
 * @param {Partida} partida
 */
function pintarPregunta(partida) {
  const { piezas, preguntas, actual } = partida;
  const pregunta = preguntas[actual];
  if (!pregunta) {
    return;
  }
  escribir(piezas.progreso, traducible(CLAVES.progreso, { numero: actual + 1, total: preguntas.length }));
  escribir(piezas.enunciado, traducible(pregunta.enunciado));
  piezas.opciones.replaceChildren(
    ...barajar(pregunta.opciones).map((opcion, posicion) => crearBoton(partida, opcion, posicion)),
  );
  piezas.explicacion.replaceChildren();
  piezas.siguiente.hidden = true;
  partida.respondida = false;
  pintarTramos(partida);
}

/**
 * @param {HTMLElement} boton
 * @param {boolean} correcta
 * @param {boolean} elegida
 */
function marcar(boton, correcta, elegida) {
  boton.classList.add(correcta ? 'es-correcta' : 'es-incorrecta');
  const icono = crear('span', { className: 'desafio-marca', textContent: correcta ? '✓' : '✗' });
  icono.setAttribute('aria-hidden', 'true');
  const palabra = escribir(
    crear('span', { className: 'solo-lectores' }),
    traducible(correcta ? CLAVES.marcaCorrecta : CLAVES.marcaIncorrecta),
  );
  boton.append(icono, palabra);
  if (elegida) {
    boton.append(escribir(crear('span', { className: 'solo-lectores' }), traducible(CLAVES.marcaTuya)));
  }
}

/**
 * @param {Partida} partida
 * @param {Opcion} elegida
 */
function responder(partida, elegida) {
  const pregunta = partida.preguntas[partida.actual];
  if (partida.respondida || !pregunta) {
    return;
  }
  partida.respondida = true;
  partida.resultados.push(elegida.correcta);
  partida.elegidas.push(elegida);
  if (elegida.correcta) {
    partida.aciertos += 1;
  } else {
    partida.falladas.push(pregunta);
  }
  const { piezas } = partida;
  for (const boton of piezas.opciones.querySelectorAll('button')) {
    const opcion = pregunta.opciones.find(({ letra }) => letra === boton.dataset.opcion);
    boton.setAttribute('aria-disabled', 'true');
    if (opcion && (opcion.correcta || opcion === elegida)) {
      marcar(boton, opcion.correcta, opcion === elegida);
    }
  }
  const veredicto = escribir(crear('strong'), traducible(elegida.correcta ? CLAVES.correcto : CLAVES.incorrecto));
  const porque = escribir(crear('span'), traducible(elegida.porque));
  const clase = elegida.correcta ? 'es-correcta' : 'es-incorrecta';
  piezas.explicacion.replaceChildren(crear('p', { className: clase }, veredicto, ' ', porque));
  const esLaUltima = partida.actual === partida.preguntas.length - 1;
  escribir(piezas.siguiente, traducible(esLaUltima ? CLAVES.verResultado : CLAVES.siguiente));
  piezas.siguiente.hidden = false;
  pintarTramos(partida);
  enfocar(piezas.siguiente);
}

/**
 * @param {Partida} partida
 */
function mostrarResultado(partida) {
  const { piezas } = partida;
  for (const pieza of [piezas.cabecera, piezas.tramos, piezas.pregunta, piezas.explicacion, piezas.siguiente]) {
    pieza.hidden = true;
  }
  piezas.resultado.hidden = false;
  piezas.pintarResultado(partida);
  enfocar(piezas.resultado);
}

/**
 * @param {Partida} partida
 */
function empezar(partida) {
  Object.assign(partida, { actual: 0, aciertos: 0, falladas: [], resultados: [], elegidas: [], respondida: false });
  const { piezas } = partida;
  piezas.resultado.hidden = true;
  for (const pieza of [piezas.cabecera, piezas.tramos, piezas.pregunta, piezas.explicacion]) {
    pieza.hidden = false;
  }
  pintarPregunta(partida);
}

/**
 * @param {Partida} partida
 */
function seguir(partida) {
  if (!partida.respondida) {
    return;
  }
  if (partida.actual === partida.preguntas.length - 1) {
    mostrarResultado(partida);
    return;
  }
  partida.actual += 1;
  pintarPregunta(partida);
  enfocar(partida.piezas.enunciado);
}

function iniciarDesafio() {
  const lista = document.querySelector('[data-desafio-lista]');
  if (!(lista instanceof HTMLElement)) {
    return;
  }
  const juego = document.querySelector('[data-desafio-juego]');
  if (!(juego instanceof HTMLElement)) {
    throw new PaginaIncompleta('Al desafío le falta su contenedor [data-desafio-juego]');
  }
  const preguntas = [...lista.querySelectorAll('[data-pregunta]')].map((elemento, posicion) => {
    if (!(elemento instanceof HTMLElement)) {
      throw new PaginaIncompleta('Una pregunta del desafío no es un elemento HTML');
    }
    return leerPregunta(elemento, posicion);
  });
  if (!preguntas.length) {
    throw new PaginaIncompleta('El desafío no tiene preguntas');
  }
  /** @type {Partida} */
  const partida = {
    preguntas,
    piezas: crearPiezas(juego),
    actual: 0,
    aciertos: 0,
    falladas: [],
    resultados: [],
    elegidas: [],
    respondida: false,
  };
  partida.piezas.siguiente.addEventListener('click', () => seguir(partida));
  juego.addEventListener('keydown', (evento) => {
    const indice = /** @type {Record<string, number>} */ (TECLAS)[evento.key.toLowerCase()];
    if (partida.respondida || indice === undefined || evento.altKey || evento.ctrlKey || evento.metaKey) {
      return;
    }
    const boton = partida.piezas.opciones.querySelectorAll('button')[indice];
    if (boton instanceof HTMLButtonElement) {
      evento.preventDefault();
      boton.click();
    }
  });
  partida.piezas.repetir.addEventListener('click', () => {
    empezar(partida);
    enfocar(partida.piezas.enunciado);
  });
  empezar(partida);
  lista.hidden = true;
  juego.hidden = false;
}

iniciarDesafio();
