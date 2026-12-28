import { crear, porId } from '../dom.js';
import { escribir } from '../idioma.js';
import { ERROR_GENERICO, ErrorFaro, esCancelacion } from './api/errores.js';
import { decirFaro, EVENTO_PENSANDO, faroEstaPensando, mostrarEspera, quitarEspera } from './conversacion.js';

/** @import { Parte } from '../textos.js' */

const BOTONES_BLOQUEABLES = 'button:not([data-volver])';

/**
 * @template Resultado
 * @typedef {Object} Espera
 * @property {Element | null} boton
 * @property {Parte} [aviso]
 * @property {() => Promise<Resultado>} trabajo
 * @property {(error: unknown) => void} [alFallar]
 * @property {(resultado: Resultado) => boolean} [conservarPensamiento]
 */

let peticionEnCurso = false;
let turno = 0;
let erroresSenalados = 0;
/**
 * @type {WeakMap<HTMLElement, () => void>}
 */
const erroresPorCampo = new WeakMap();

/**
 * @returns {boolean}
 */
export function hayPeticionEnCurso() {
  return peticionEnCurso;
}

/**
 * @param {Parte} aviso
 * @returns {void}
 */
export function anunciar(aviso) {
  escribir(porId('rc-estado'), aviso);
}

/**
 * @param {Parte} explicacion
 * @returns {HTMLElement}
 */
export function mostrarError(explicacion) {
  return decirFaro(explicacion, { tipo: 'error' });
}

/**
 * @param {HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null} campo
 * @param {HTMLElement} mensaje
 * @returns {void}
 */
function marcarCampoConError(campo, mensaje) {
  if (!campo) {
    return;
  }
  erroresPorCampo.get(campo)?.();
  erroresSenalados += 1;
  mensaje.id = `rc-error-${erroresSenalados}`;
  const descripcionesAntes = campo.getAttribute('aria-describedby');
  const citados = (descripcionesAntes ?? '').split(/\s+/).filter(Boolean);
  campo.setAttribute('aria-invalid', 'true');
  campo.setAttribute('aria-describedby', [...new Set([...citados, mensaje.id])].join(' '));
  const limpiar = new AbortController();
  const quitarLaMarca = () => {
    limpiar.abort();
    erroresPorCampo.delete(campo);
    campo.removeAttribute('aria-invalid');
    if (descripcionesAntes === null) {
      campo.removeAttribute('aria-describedby');
    } else {
      campo.setAttribute('aria-describedby', descripcionesAntes);
    }
  };
  erroresPorCampo.set(campo, quitarLaMarca);
  const grupo = campo.type === 'radio' ? campo.closest('fieldset') : null;
  /** @param {Event} evento */
  const alCorregir = (evento) => {
    const objetivo = /** @type {{ type?: string, name?: string } | null} */ (evento.target);
    if (grupo && (objetivo?.type !== 'radio' || objetivo.name !== campo.name)) {
      return;
    }
    quitarLaMarca();
  };
  for (const cambio of ['input', 'change']) {
    (grupo ?? campo).addEventListener(cambio, alCorregir, { signal: limpiar.signal });
  }
}

/**
 * @param {HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null} campo
 * @param {Parte} explicacion
 * @returns {HTMLElement}
 */
export function mostrarErrorDe(campo, explicacion) {
  const mensaje = mostrarError(explicacion);
  marcarCampoConError(campo, mensaje);
  return mensaje;
}

/**
 * @param {HTMLElement} contenedor
 * @param {{ tipo: string, texto: Parte }[]} avisos
 * @returns {void}
 */
export function pintarAvisos(contenedor, avisos) {
  const parrafos = avisos.map((aviso) => {
    const parrafo = escribir(crear('p'), aviso.texto);
    parrafo.dataset.tipo = aviso.tipo;
    return parrafo;
  });
  contenedor.replaceChildren(...parrafos);
}

/**
 * @param {HTMLElement | null | undefined} elemento
 * @returns {void}
 */
export function enfocar(elemento) {
  elemento?.focus();
}

/** @param {HTMLElement | null | undefined} destino */
export function enfocarAlMostrar(destino) {
  if (!destino) {
    return;
  }
  const intentar = () => {
    if (!destino.isConnected) {
      return;
    }
    if (faroEstaPensando()) {
      document.addEventListener(EVENTO_PENSANDO, intentar, { once: true });
    } else if (!document.activeElement || document.activeElement === document.body) {
      destino.focus();
    }
  };
  intentar();
}

/**
 * @param {Element | null | undefined} formulario
 * @param {boolean} ocupado
 * @returns {void}
 */
function marcarOcupado(formulario, ocupado) {
  if (!formulario) {
    return;
  }
  if (ocupado) {
    formulario.setAttribute('aria-busy', 'true');
  } else {
    formulario.removeAttribute('aria-busy');
  }
  for (const boton of formulario.querySelectorAll(BOTONES_BLOQUEABLES)) {
    if (ocupado) {
      boton.setAttribute('aria-disabled', 'true');
    } else {
      boton.removeAttribute('aria-disabled');
    }
  }
}

/**
 * @param {unknown} error
 * @param {(explicacion: Parte) => void} [avisar]
 * @returns {void}
 */
export function avisarDelFallo(error, avisar = mostrarError) {
  const esDeFaro = error instanceof ErrorFaro;
  avisar(esDeFaro ? error.explicacion : ERROR_GENERICO);
  if (!esDeFaro) {
    console.error(error);
  }
}

/** @param {Parte | undefined} aviso */
function anunciarEspera(aviso) {
  if (aviso !== undefined) {
    mostrarEspera(aviso);
  }
}

/**
 * @template Resultado
 * @param {Espera<Resultado>} espera
 * @returns {Promise<Resultado | undefined>}
 */
export async function enEspera({ boton, aviso, trabajo, alFallar = avisarDelFallo, conservarPensamiento }) {
  if (peticionEnCurso) {
    return undefined;
  }
  turno += 1;
  const miTurno = turno;
  const formulario = boton?.closest('form');
  peticionEnCurso = true;
  marcarOcupado(formulario, true);
  anunciarEspera(aviso);
  let conservar = false;
  try {
    const resultado = await trabajo();
    if (miTurno !== turno) {
      return undefined;
    }
    conservar = conservarPensamiento?.(resultado) ?? false;
    return resultado;
  } catch (error) {
    if (miTurno !== turno) {
      return undefined;
    }
    quitarEspera();
    if (!esCancelacion(error)) {
      alFallar(error);
    }
    return undefined;
  } finally {
    if (miTurno === turno) {
      peticionEnCurso = false;
      marcarOcupado(formulario, false);
      if (!conservar) {
        quitarEspera();
      }
    }
  }
}

/**
 * @returns {void}
 */
export function soltarEspera() {
  turno += 1;
  peticionEnCurso = false;
  for (const formulario of document.querySelectorAll('form[aria-busy]')) {
    marcarOcupado(formulario, false);
  }
  quitarEspera();
}
