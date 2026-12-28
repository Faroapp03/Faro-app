import { crear } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { MAX_TAREA as MAX_LETRAS_TAREA } from '../protocolo-web.js';
import { traducible } from '../textos.js';
import { datoOficial } from './datos-traducidos.js';
import { anularEmparejamiento, emparejamientoCaducado } from './estado.js';
import { formatearNumero, recortar } from './formato.js';
import { hayPeticionEnCurso } from './pagina.js';

/** @import { Tarea } from './estado.js' */
/** @import { TareaOficial } from './traduccion-api.js' */
/** @import { Tiempo } from '../../../src/dominio/tipos-entrada.ts' */

export { MAX_TAREA as MAX_LETRAS_TAREA } from '../protocolo-web.js';

const LETRAS_TAREA_EN_INGLES = 90;
const IDIOMA_DE_LA_OIT = 'en';
/**
 * @type {readonly Tiempo[]}
 */
const TIEMPOS = Object.freeze(['poco', 'algo', 'mucho']);
const ROTULO_DEL_TIEMPO = Object.freeze({
  mucho: traducible('recorrido.tiempo.mucho'),
  algo: traducible('recorrido.tiempo.algo'),
  poco: traducible('recorrido.tiempo.poco'),
});
/** @typedef {(elemento: HTMLElement) => HTMLElement} Nombrar */

/**
 * @param {Pick<TareaOficial, 'corto' | 'texto_es'>} tareaOficial
 * @returns {string | null}
 */
export function nombreEnCastellano(tareaOficial) {
  return tareaOficial.corto || tareaOficial.texto_es || null;
}

/**
 * @param {TareaOficial} tareaOficial
 */
function nombreEnIngles(tareaOficial) {
  return recortar(tareaOficial.texto_en, LETRAS_TAREA_EN_INGLES);
}

/**
 * @template {HTMLElement} Elemento
 * @param {Elemento} elemento
 * @param {TareaOficial} tareaOficial
 * @returns {Elemento}
 */
export function escribirNombreOficial(elemento, tareaOficial) {
  const enCastellano = nombreEnCastellano(tareaOficial);
  if (enCastellano) {
    return escribir(elemento, datoOficial(enCastellano));
  }
  elemento.append(crear('span', { lang: IDIOMA_DE_LA_OIT, textContent: nombreEnIngles(tareaOficial) }));
  return escribir(elemento, traducible('recorrido.tarea.en-ingles'));
}

/**
 * @param {Tarea} tarea
 * @param {Nombrar} [nombrar]
 * @returns {HTMLFieldSetElement}
 */
export function crearSelectorTiempo(tarea, nombrar = (elemento) => escribir(elemento, tarea.texto)) {
  const opciones = TIEMPOS.map((valor) => {
    const opcion = crear('input', {
      type: 'radio',
      name: `tiempo-${tarea.id}`,
      value: valor,
      checked: tarea.tiempo === valor,
    });
    opcion.addEventListener('change', () => {
      tarea.tiempo = valor;
      const fila = opcion.closest('li');
      if (fila) {
        delete fila.dataset.falta;
      }
    });
    return crear('label', {}, opcion, escribir(crear('span'), ROTULO_DEL_TIEMPO[valor]));
  });
  return crear(
    'fieldset',
    { className: 'rc-tiempo' },
    crear(
      'legend',
      {},
      escribir(crear('span'), traducible('recorrido.tiempo.pregunta')),
      document.createTextNode(' '),
      nombrar(crear('span', { className: 'solo-lectores' })),
    ),
    ...opciones,
  );
}

/** @param {Tarea} tarea */
function crearCampoDeTarea(tarea) {
  const campo = crear('input', {
    type: 'text',
    id: `tarea-${tarea.id}`,
    value: tarea.texto,
    maxLength: MAX_LETRAS_TAREA,
    autocomplete: 'off',
  });
  campo.addEventListener('input', () => {
    tarea.texto = campo.value;
  });
  return campo;
}

/**
 * @param {number} orden
 * @param {() => void} alQuitar
 */
function crearBotonQuitar(orden, alQuitar) {
  const quitar = escribir(
    crear('button', { type: 'button', className: 'rc-quitar' }),
    traducible('recorrido.tarea.quitar'),
  );
  escribirAtributo(
    quitar,
    'aria-label',
    traducible('recorrido.tarea.quitar-nombre', { numero: formatearNumero(orden) }),
  );
  quitar.addEventListener('click', () => {
    if (!hayPeticionEnCurso()) {
      alQuitar();
    }
  });
  return quitar;
}

/**
 * @param {Tarea} tarea
 * @param {HTMLInputElement} campoTexto
 * @returns {Nombrar}
 */
function nombreEditable(tarea, campoTexto) {
  return (elemento) => {
    const actualizar = () => escribir(elemento, tarea.texto);
    campoTexto.addEventListener('input', actualizar);
    return actualizar();
  };
}

/**
 * @param {Tarea} tarea
 * @param {number} orden
 * @param {{alQuitar:() => void, alSoltarReferencia?:() => void}} acciones
 */
export function crearFilaDeTarea(tarea, orden, { alQuitar, alSoltarReferencia }) {
  const campoTexto = crearCampoDeTarea(tarea);
  campoTexto.addEventListener('change', () => {
    if (emparejamientoCaducado(tarea)) {
      anularEmparejamiento(tarea);
      alSoltarReferencia?.();
    }
  });
  const nombrar = nombreEditable(tarea, campoTexto);
  const cabecera = crear(
    'div',
    { className: 'rc-tarea-cabecera' },
    escribir(
      crear('label', { htmlFor: `tarea-${tarea.id}` }),
      traducible('recorrido.tarea.numero', { numero: formatearNumero(orden) }),
    ),
    crearBotonQuitar(orden, alQuitar),
  );
  const fila = crear('li', { className: 'rc-tarea' }, cabecera, campoTexto, crearSelectorTiempo(tarea, nombrar));
  fila.dataset.tarea = String(tarea.id);
  return fila;
}
