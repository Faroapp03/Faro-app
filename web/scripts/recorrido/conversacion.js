import { crear, porId } from '../dom.js';
import { escribir } from '../idioma.js';
import { inicioDelTramo, MEDIDAS, medirTramo } from '../marcas-de-tiempo.js';
import { traducible } from '../textos.js';
import { pasoDelPensamiento, plegarPensamiento, terminarElPaso } from './presentacion-del-pensamiento.js';
import { textoDelMotor } from './traduccion-api.js';

/** @import { Parte, Traducible } from '../textos.js' */
/** @import { Aviso } from './traduccion-api.js' */
/** @import { Idioma } from '../textos.js' */

/**
 * @typedef {Parte | Node | (Parte | Node)[]} Partes
 */
/**
 * @typedef {{ texto: Parte, accion?: () => void, volver?: number, clase?: string, conservar?: boolean,
 *   nombre?: string, titulo?: string, principal?: boolean }} Sugerencia
 */

/**
 * @param {'faro' | 'persona'} autor
 * @returns {Traducible}
 */
function autorDe(autor) {
  return traducible(autor === 'persona' ? 'recorrido.autor.persona' : 'recorrido.autor.faro');
}
const NOMBRE_DE = Object.freeze({
  faro: traducible('recorrido.lector.faro'),
  persona: traducible('recorrido.lector.persona'),
});
const INICIAL_DE_FARO = 'F';
export const AVISO_DE_AYUDA = 'ayuda';
const TEXTO_DE_AYUDA = traducible('recorrido.ayuda.024');
/**
 * @type {Readonly<Record<string, Traducible>>}
 */
const AVISOS_DEL_DICCIONARIO = Object.freeze({
  'datos-personales': traducible('recorrido.aviso-del-motor.datos-personales'),
  'fuera-de-tema': traducible('recorrido.aviso-del-motor.fuera-de-tema'),
});
const TELEFONOS_DE_AYUDA = Object.freeze(['024', '112']);

/**
 * @type {HTMLElement | null}
 */
let espera = null;

function elLog() {
  return porId('conversacion');
}
function laFilaDeSugerencias() {
  return porId('sugerencias');
}

/**
 * @param {Partes} partes
 * @returns {Node[]}
 */
function parrafos(partes) {
  return [partes].flat().map((parte) => (parte instanceof Node ? parte : escribir(crear('p'), parte)));
}

/**
 * @template {keyof HTMLElementTagNameMap} Etiqueta
 * @param {Etiqueta} etiqueta
 * @param {Partial<HTMLElementTagNameMap[Etiqueta]>} propiedades
 */
function soloVisible(etiqueta, propiedades) {
  const elemento = crear(etiqueta, propiedades);
  elemento.setAttribute('aria-hidden', 'true');
  return elemento;
}

/**
 * @param {'faro' | 'persona'} autor
 * @param {Partes} partes
 * @param {string} [tipo]
 */
function crearMensaje(autor, partes, tipo) {
  const texto = crear(
    'div',
    { className: 'rc-texto' },
    escribir(crear('span', { className: 'solo-lectores' }), NOMBRE_DE[autor]),
    ...parrafos(partes),
  );
  const turno = crear(
    'div',
    { className: 'rc-turno' },
    escribir(soloVisible('p', { className: 'rc-autor' }), autorDe(autor)),
    texto,
  );
  const mensaje = crear('div', { className: 'rc-mensaje' }, turno);
  mensaje.dataset.autor = autor;
  if (tipo) {
    mensaje.dataset.tipo = tipo;
  }
  if (autor === 'faro') {
    mensaje.prepend(soloVisible('span', { className: 'rc-avatar rc-monograma', textContent: INICIAL_DE_FARO }));
  }
  return mensaje;
}

/**
 * @param {Element | null | undefined} elemento
 * @param {ScrollLogicalPosition} [bloque]
 */
export function llevarALaVista(elemento, bloque = 'nearest') {
  elemento?.scrollIntoView({ block: bloque });
}

/** @param {Partes} partes */
function completarEspera(partes) {
  const mensaje = espera;
  const pensamiento = mensaje?.querySelector('.rc-pensamiento');
  const texto = pensamiento?.parentElement;
  const contenido = [partes].flat();
  const indice = pensamiento ? contenido.indexOf(pensamiento) : -1;
  if (!mensaje || !pensamiento || !texto || indice < 0) {
    return null;
  }
  espera = null;
  delete mensaje.dataset.tipo;
  texto.querySelector('.rc-escribiendo')?.remove();
  texto.querySelector('p')?.remove();
  pensamiento.before(...parrafos(contenido.slice(0, indice)));
  texto.append(...parrafos(contenido.slice(indice + 1)));
  return mensaje;
}

/**
 * @param {Partes} partes
 * @param {{ tipo?: 'saludo' | 'error' | 'nota' | 'espera', desplazar?: boolean }} [opciones]
 * @returns {HTMLElement}
 */
export function decirFaro(partes, { tipo, desplazar = true } = {}) {
  const mensaje = completarEspera(partes) ?? crearMensaje('faro', partes, tipo);
  if (!mensaje.isConnected) {
    quitarEspera();
    elLog().append(mensaje);
  }
  if (desplazar) {
    llevarALaVista(mensaje);
  }
  return mensaje;
}

/**
 * @param {Parte} dicho
 * @returns {HTMLElement}
 */
export function decirPersona(dicho) {
  quitarSugerencias();
  document.body.dataset.conversacion = 'empezada';
  const mensaje = crearMensaje('persona', dicho);
  elLog().append(mensaje);
  llevarALaVista(mensaje);
  return mensaje;
}

/**
 * @param {Parte} aviso
 */
export function mostrarEspera(aviso) {
  if (espera) {
    return actualizarEspera(aviso);
  }
  const puntos = soloVisible('span', { className: 'rc-escribiendo' });
  puntos.append(crear('i'), crear('i'), crear('i'));
  espera = decirFaro([puntos, aviso], { tipo: 'espera' });
}

/**
 * @param {Parte} aviso
 */
export function actualizarEspera(aviso) {
  /** @type {HTMLParagraphElement | null | undefined} */
  const parrafo = espera?.querySelector('.rc-texto p');
  if (parrafo) {
    escribir(parrafo, aviso);
  }
}

/** @returns {HTMLElement | null} */
export function textoDeLaEspera() {
  return espera?.querySelector('.rc-texto') ?? null;
}

export function quitarEspera() {
  espera?.remove();
  espera = null;
}

/**
 * @param {Sugerencia[]} opciones
 * @returns {HTMLButtonElement | undefined}
 */
export function ofrecerSugerencias(opciones) {
  const botones = opciones.map(crearSugerencia);
  laFilaDeSugerencias().replaceChildren(...botones);
  laFilaDeSugerencias().hidden = !botones.length;
  return botones[0];
}

/** @param {Sugerencia} opcion */
function crearSugerencia({ texto, accion, volver, clase, conservar = false, nombre, titulo, principal = false }) {
  const estilo = principal ? 'rc-boton-principal' : 'rc-sugerencia';
  const className = clase ? `${estilo} ${clase}` : estilo;
  const boton = escribir(crear('button', { type: 'button', className }), texto);
  if (nombre) {
    boton.setAttribute('aria-label', nombre);
  }
  if (titulo) {
    boton.title = titulo;
  }
  if (volver) {
    boton.dataset.volver = String(volver);
  }
  if (accion) {
    boton.addEventListener('click', () => {
      if (!conservar) {
        quitarSugerencias();
      }
      accion();
    });
  }
  return boton;
}

/**
 * @param {Sugerencia[]} opciones
 * @param {Sugerencia[]} alternativas
 */
export function ofrecerEleccionDeOcupacion(opciones, alternativas) {
  const grupo = crear(
    'fieldset',
    { className: 'rc-grupo rc-opciones' },
    escribir(crear('legend', { className: 'solo-lectores' }), traducible('recorrido.ocupacion.leyenda')),
  );
  const casillas = opciones.map(({ texto, nombre, titulo }) => {
    const casilla = crear('input', { type: 'radio', name: 'respuesta-ocupacion', required: true });
    if (nombre) {
      casilla.setAttribute('aria-label', nombre);
    }
    grupo.append(
      crear('label', { className: 'rc-opcion', title: titulo ?? '' }, casilla, escribir(crear('strong'), texto)),
    );
    return casilla;
  });
  const continuar = escribir(
    crear('button', { type: 'submit', className: 'rc-boton-principal', disabled: true }),
    traducible('recorrido.continuar'),
  );
  const formulario = crear(
    'form',
    { className: 'rc-pregunta-eleccion', autocomplete: 'off' },
    grupo,
    crear('div', { className: 'rc-acciones' }, continuar),
  );
  grupo.addEventListener('change', () => {
    continuar.disabled = !casillas.some((casilla) => casilla.checked);
  });
  formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();
    opciones[casillas.findIndex((casilla) => casilla.checked)]?.accion?.();
  });

  const titulo = escribir(
    crear('p', { className: 'rc-pregunta-alternativas-titulo', id: 't-alternativas-ocupacion' }),
    traducible('recorrido.ocupacion.otras-respuestas'),
  );
  const clase = 'rc-sugerencia-secundaria rc-respuesta-en-fila';
  const botones = alternativas.map((opcion) => crearSugerencia({ ...opcion, clase }));
  const filas = crear('div', { className: 'rc-respuestas-en-filas' }, ...botones);
  const salidas = crear('div', { className: 'rc-pregunta-alternativas' }, titulo, filas);
  salidas.setAttribute('role', 'group');
  salidas.setAttribute('aria-labelledby', titulo.id);
  const fila = laFilaDeSugerencias();
  fila.replaceChildren(formulario, salidas);
  fila.hidden = false;
  return casillas[0];
}

export function quitarSugerencias() {
  ofrecerSugerencias([]);
}

/**
 * @param {Aviso[]} avisos
 * @returns {boolean}
 */
export function hayAvisoDeAyuda(avisos) {
  return avisos.some((aviso) => aviso.tipo === AVISO_DE_AYUDA);
}

function parrafoDeAyuda() {
  const enlaces = TELEFONOS_DE_AYUDA.map((numero) => crear('a', { href: `tel:${numero}`, textContent: numero }));
  return escribir(crear('p', {}, ...enlaces), TEXTO_DE_AYUDA);
}

/**
 * @param {Aviso} aviso
 * @param {Idioma} idioma
 * @returns {Parte | Node}
 */
function parteDelAviso(aviso, idioma) {
  if (aviso.tipo === AVISO_DE_AYUDA) {
    return parrafoDeAyuda();
  }
  const fijo = Object.hasOwn(AVISOS_DEL_DICCIONARIO, aviso.tipo) ? AVISOS_DEL_DICCIONARIO[aviso.tipo] : undefined;
  return fijo ?? textoDelMotor(aviso.texto, idioma);
}

/**
 * @param {Aviso[]} avisos
 * @param {Idioma} idioma
 * @param {{ desplazar?: boolean }} [opciones]
 */
export function decirAvisos(avisos, idioma, { desplazar = true } = {}) {
  for (const aviso of avisos) {
    const nota = decirFaro(parteDelAviso(aviso, idioma), { tipo: 'nota', desplazar });
    nota.dataset.aviso = aviso.tipo;
  }
}

/**
 * @param {string} tipo
 * @returns {boolean}
 */
export function avisoYaDicho(tipo) {
  return [...elLog().children].some((mensaje) => /** @type {HTMLElement} */ (mensaje).dataset.aviso === tipo);
}

const MS_POR_PASO = 870;
const MS_DEL_PLIEGUE = 650;
const MAX_PASOS = 5;
let pensamientos = 0;
let enCurso = 0;
/** @type {Set<ReturnType<typeof setTimeout>>} */
const relojesDelPensamiento = new Set();
/** @param {() => void} accion @param {number} ms */
function despuesDelPensamiento(accion, ms) {
  const reloj = setTimeout(() => {
    relojesDelPensamiento.delete(reloj);
    accion();
  }, ms);
  relojesDelPensamiento.add(reloj);
}
export const EVENTO_PENSANDO = 'faro-pensando';
/**
 * @type {WeakMap<HTMLElement, () => void>}
 */
const alResponder = new WeakMap();
/** @type {WeakMap<HTMLElement, number>} */
const inicioDelPensamiento = new WeakMap();
/** @type {WeakSet<HTMLElement>} */
const enPresentacion = new WeakSet();

function sinMovimiento() {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
}

/**
 * @param {HTMLElement} bloque
 */
function mostrarLaRespuesta(bloque) {
  bloque.dataset.estado = 'hecho';
  const inicio = inicioDelPensamiento.get(bloque);
  if (inicio !== undefined) {
    medirTramo(MEDIDAS.pensamiento, inicio, { pasos: pasosDe(bloque).children.length });
  }
  cambiarPensando(-1);
  const mensaje = bloque.closest('.rc-mensaje');
  if (!mensaje?.isConnected) {
    return;
  }
  llevarALaVista(elLog().lastElementChild);
  if (mensaje.getBoundingClientRect().top < 0) {
    llevarALaVista(mensaje, 'start');
  }
  alResponder.get(bloque)?.();
}

/**
 * @param {number} cambio
 */
function cambiarPensando(cambio) {
  enCurso = Math.max(0, enCurso + cambio);
  if (typeof Event === 'function') {
    globalThis.document?.dispatchEvent?.(new Event(EVENTO_PENSANDO));
  }
}

/** @returns {boolean} */
export function faroEstaPensando() {
  return enCurso > 0;
}

/** @param {HTMLElement} lista */
function empezarElPaso(lista, /** @type {Parte} */ texto, /** @type {number} */ ms) {
  const paso = pasoDelPensamiento(texto);
  lista.append(paso);
  if (paso.isConnected) {
    llevarALaVista(paso);
  }
  const progreso = paso.querySelector('.rc-pensamiento-progreso');
  if (!sinMovimiento() && typeof progreso?.animate === 'function') {
    progreso.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: ms,
      easing: 'linear',
      fill: 'forwards',
    });
  }
}

/**
 * @param {HTMLElement} bloque
 */
function recogerElPensamiento(bloque) {
  if (!sinMovimiento()) {
    bloque.getBoundingClientRect();
  }
  plegarPensamiento(bloque, true);
}

/** @returns {HTMLElement} */
function bloqueDelPensamiento() {
  pensamientos += 1;
  const id = `rc-pensamiento-${pensamientos}`;
  const cabeza = crear(
    'button',
    { type: 'button', className: 'rc-pensamiento-cabeza' },
    escribir(crear('span', { className: 'rc-pensamiento-titulo' }), traducible('recorrido.pensamiento.pensando')),
    soloVisible('span', { className: 'rc-pensamiento-flecha' }),
  );
  cabeza.setAttribute('aria-expanded', 'true');
  cabeza.setAttribute('aria-controls', id);
  const lista = crear('ol', { className: 'rc-pensamiento-pasos' });
  const cuerpo = crear('div', { className: 'rc-pensamiento-cuerpo', id }, crear('div', {}, lista));
  const bloque = crear('div', { className: 'rc-pensamiento' }, cabeza, cuerpo);
  bloque.dataset.estado = 'pensando';
  cabeza.addEventListener('click', () => plegarPensamiento(bloque, !bloque.hasAttribute('data-plegado')));
  return bloque;
}

/** @param {HTMLElement} bloque @returns {HTMLElement} */
function pasosDe(bloque) {
  return /** @type {HTMLElement} */ (bloque.querySelector('.rc-pensamiento-pasos'));
}

/**
 * @param {Parte} primerPaso
 * @param {{ animarPrimerPaso?: boolean }} [opciones]
 * @returns {HTMLElement}
 */
export function empezarAPensar(primerPaso, { animarPrimerPaso = true } = {}) {
  const bloque = bloqueDelPensamiento();
  espera?.querySelector('.rc-texto')?.append(bloque);
  if (animarPrimerPaso) {
    inicioDelPensamiento.set(bloque, inicioDelTramo());
    empezarElPaso(pasosDe(bloque), primerPaso, MS_POR_PASO);
  }
  return bloque;
}

/**
 * @param {Parte[]} textos
 * @param {{ alAparecer?: () => void, empezado?: HTMLElement | null }} [opciones]
 * @returns {HTMLElement}
 */
export function crearPensamientoEnCurso(textos, { alAparecer, empezado = null } = {}) {
  const sigue = empezado?.dataset.estado === 'pensando' && !enPresentacion.has(empezado) ? empezado : null;
  const bloque = sigue ?? bloqueDelPensamiento();
  bloque.hidden = false;
  enPresentacion.add(bloque);
  if (!inicioDelPensamiento.has(bloque)) {
    inicioDelPensamiento.set(bloque, inicioDelTramo());
  }
  const lista = pasosDe(bloque);
  const pasos = textos.slice(0, MAX_PASOS);
  if (alAparecer) {
    alResponder.set(bloque, alAparecer);
  }
  cambiarPensando(1);
  const transcurrido = sigue ? inicioDelTramo() - (inicioDelPensamiento.get(bloque) ?? 0) : 0;
  const primerPasoPendiente = Math.max(0, MS_POR_PASO - transcurrido);
  const siguiente = (/** @type {number} */ indice, duracion = MS_POR_PASO) => {
    if (indice > 0) {
      terminarElPaso(lista);
    }
    if (indice >= pasos.length) {
      if (indice === 0) {
        terminarElPaso(lista);
      }
      escribir(
        /** @type {HTMLElement} */ (bloque.querySelector('.rc-pensamiento-titulo')),
        traducible('recorrido.pensamiento.resumen'),
      );
      bloque.dataset.estado = 'recogiendo';
      recogerElPensamiento(bloque);
      despuesDelPensamiento(() => mostrarLaRespuesta(bloque), sinMovimiento() ? 0 : MS_DEL_PLIEGUE);
      return;
    }
    if (indice >= lista.children.length) {
      empezarElPaso(lista, pasos[indice], MS_POR_PASO);
    }
    despuesDelPensamiento(() => siguiente(indice + 1), duracion);
  };
  siguiente(0, primerPasoPendiente);
  return bloque;
}

export function vaciarConversacion() {
  for (const reloj of relojesDelPensamiento) {
    clearTimeout(reloj);
  }
  relojesDelPensamiento.clear();
  if (enCurso > 0) {
    cambiarPensando(-enCurso);
  }
  quitarEspera();
  quitarSugerencias();
  elLog().replaceChildren();
  delete document.body.dataset.conversacion;
  delete document.body.dataset.entrega;
  document.getElementById('volver-documentos')?.remove();
}
