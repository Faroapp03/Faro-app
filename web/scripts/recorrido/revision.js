import { porId } from '../dom.js';
import { traducible } from '../textos.js';
import { anularEmparejamiento, emparejamientoCaducado, estado, MIN_LETRAS_TAREA } from './estado.js';
import { contarLetras } from './formato.js';
import { anunciar, enfocar, mostrarErrorDe } from './pagina.js';
import { pedirTareaNueva, pintarTareas } from './paso-tareas.js';

/** @import { Tarea } from './estado.js' */

/** @returns {boolean} */
function hayTareas() {
  if (estado.tareas.length) {
    return true;
  }
  anunciar(traducible('recorrido.tareas.falta.una-tarea'));
  pedirTareaNueva();
  return false;
}

/**
 * @returns {boolean}
 */
function textosSuficientes() {
  const posicion = estado.tareas.findIndex((tarea) => contarLetras(tarea.texto) < MIN_LETRAS_TAREA);
  const corta = estado.tareas[posicion];
  if (corta === undefined) {
    return true;
  }
  const campo = porId(`tarea-${corta.id}`, HTMLInputElement);
  mostrarErrorDe(campo, traducible('recorrido.revision.corta', { minimo: MIN_LETRAS_TAREA, numero: posicion + 1 }));
  enfocar(campo);
  return false;
}

function soltarReferenciasCaducadas() {
  const caducadas = estado.tareas.filter(emparejamientoCaducado);
  for (const tarea of caducadas) {
    anularEmparejamiento(tarea);
  }
  if (caducadas.length) {
    pintarTareas();
  }
}

/**
 * @returns {boolean}
 */
function tiemposIndicados() {
  const sinTiempo = estado.tareas.filter((tarea) => !tarea.tiempo);
  const primera = sinTiempo[0];
  if (primera === undefined) {
    return true;
  }
  /** @param {Tarea} tarea @returns {HTMLElement | null} */
  const filaDe = (tarea) => {
    const fila = document.querySelector(`[data-tarea="${tarea.id}"]`);
    return fila instanceof HTMLElement ? fila : null;
  };
  for (const tarea of sinTiempo) {
    const fila = filaDe(tarea);
    if (fila) {
      fila.dataset.falta = 'tiempo';
    }
  }
  const falta =
    sinTiempo.length === 1
      ? traducible('recorrido.revision.falta-tiempo-una')
      : traducible('recorrido.revision.falta-tiempo', { numero: sinTiempo.length });
  const radio = filaDe(primera)?.querySelector("input[type='radio']");
  const primerTiempo = radio instanceof HTMLInputElement ? radio : null;
  mostrarErrorDe(primerTiempo, falta);
  enfocar(primerTiempo);
  return false;
}

/**
 * @returns {boolean}
 */
export function tareasListas() {
  if (!hayTareas() || !textosSuficientes()) {
    return false;
  }
  soltarReferenciasCaducadas();
  return tiemposIndicados();
}
