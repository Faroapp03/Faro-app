import { acercar, arrastrar, girar, PASO_DE_GIRO_GRADOS } from './esfera.js';

const UMBRAL_DE_ARRASTRE_PX = 4;
const TECLAS = Object.freeze({
  ArrowLeft: 'izquierda',
  ArrowRight: 'derecha',
  ArrowUp: 'arriba',
  ArrowDown: 'abajo',
  '+': 'acercar',
  '=': 'acercar',
  '-': 'alejar',
});
const GIROS = Object.freeze(
  /** @type {const} */ ({ izquierda: [-1, 0], derecha: [1, 0], arriba: [0, 1], abajo: [0, -1] }),
);

/**
 * @typedef {{ clientX: number, clientY: number }} Puntero
 */
/**
 * @typedef {Object} Controles
 * @property {() => import('./esfera.js').Vista} vista
 * @property {(ancho: number, alto: number, zoom: number) => number} radio
 * @property {(vista: import('./esfera.js').Vista) => void} mover
 * @property {(puntero: Puntero) => void} pulsar
 * @property {(puntero: Puntero) => boolean} sobreDatos
 * @property {() => boolean} volver
 * @property {() => void} centrar
 */
/**
 * @typedef {Object} Arrastre
 * @property {number} id
 * @property {number} ultimoX
 * @property {number} ultimoY
 * @property {number} desdeX
 * @property {number} desdeY
 * @property {boolean} girando
 */

/**
 * @param {string} tecla
 * @returns {tecla is keyof typeof TECLAS}
 */
function esTeclaDelGlobo(tecla) {
  return Object.hasOwn(TECLAS, tecla);
}

/**
 * @param {HTMLCanvasElement} lienzo
 * @param {Controles} controles
 * @param {Arrastre | null} arrastre
 * @param {PointerEvent} evento
 */
function alMover(lienzo, controles, arrastre, evento) {
  if (!arrastre || arrastre.id !== evento.pointerId) {
    lienzo.classList.toggle('globo-lienzo--con-datos', controles.sobreDatos(evento));
    return;
  }
  const recorrido = Math.hypot(evento.clientX - arrastre.desdeX, evento.clientY - arrastre.desdeY);
  arrastre.girando ||= recorrido > UMBRAL_DE_ARRASTRE_PX;
  if (!arrastre.girando) {
    return;
  }
  const caja = lienzo.getBoundingClientRect();
  const vista = controles.vista();
  const radio = controles.radio(caja.width, caja.height, vista.zoom);
  controles.mover(arrastrar(vista, evento.clientX - arrastre.ultimoX, evento.clientY - arrastre.ultimoY, radio));
  arrastre.ultimoX = evento.clientX;
  arrastre.ultimoY = evento.clientY;
}

/**
 * @param {HTMLCanvasElement} lienzo
 * @param {Controles} controles
 * @param {AbortSignal} signal
 */
function escucharPuntero(lienzo, controles, signal) {
  /** @type {Arrastre | null} */
  let arrastre = null;
  const reiniciar = () => {
    arrastre = null;
  };
  const alPulsar = (/** @type {PointerEvent} */ evento) => {
    if (evento.button !== 0) {
      return;
    }
    const { pointerId: id, clientX: ultimoX, clientY: ultimoY } = evento;
    arrastre = { id, ultimoX, ultimoY, desdeX: ultimoX, desdeY: ultimoY, girando: false };
    lienzo.setPointerCapture(id);
  };
  const alSoltar = (/** @type {PointerEvent} */ evento) => {
    if (arrastre?.id === evento.pointerId && !arrastre.girando) {
      controles.pulsar(evento);
    }
    reiniciar();
  };
  lienzo.addEventListener('pointerdown', alPulsar, { signal });
  lienzo.addEventListener('pointermove', (evento) => alMover(lienzo, controles, arrastre, evento), { signal });
  lienzo.addEventListener('pointerup', alSoltar, { signal });
  lienzo.addEventListener('pointercancel', reiniciar, { signal });
}

/**
 * @param {import('./esfera.js').Vista} vista
 * @param {Exclude<import('./panel.js').Accion, 'centrar'>} accion
 * @returns {import('./esfera.js').Vista}
 */
function vistaTras(vista, accion) {
  if (accion === 'acercar') {
    return acercar(vista, 1);
  }
  if (accion === 'alejar') {
    return acercar(vista, -1);
  }
  const [longitud, latitud] = GIROS[accion];
  return girar(vista, longitud * PASO_DE_GIRO_GRADOS, latitud * PASO_DE_GIRO_GRADOS);
}

/**
 * @param {import('./panel.js').Partes} partes
 * @param {Controles} controles
 * @param {AbortSignal} signal
 */
export function escuchar({ raiz, lienzo, mandos }, controles, signal) {
  escucharPuntero(lienzo, controles, signal);
  const moverCon = (/** @type {Exclude<import('./panel.js').Accion, 'centrar'>} */ accion) =>
    controles.mover(vistaTras(controles.vista(), accion));
  lienzo.addEventListener(
    'keydown',
    (evento) => {
      if (evento.ctrlKey || evento.metaKey || evento.altKey || !esTeclaDelGlobo(evento.key)) {
        return;
      }
      evento.preventDefault();
      moverCon(TECLAS[evento.key]);
    },
    { signal },
  );
  for (const [accion, boton] of mandos) {
    const alPulsar = accion === 'centrar' ? () => controles.centrar() : () => moverCon(accion);
    boton.addEventListener('click', alPulsar, { signal });
  }
  raiz.addEventListener(
    'keydown',
    (evento) => {
      if (evento.key === 'Escape' && controles.volver()) {
        evento.preventDefault();
      }
    },
    { signal },
  );
}
