import { crear } from './dom.js';
import { escribir } from './idioma.js';
import { fragmentosDe, informeDe } from './lectura-del-informe.js';
import { esIdioma, traducible } from './textos.js';

/** @import { Fragmento } from './lectura-del-informe.js' */
/** @import { Idioma } from './textos.js' */

const ID_DEL_BOTON = 'escuchar';
const ID_DE_PARAR = 'parar-lectura';
const ID_DE_LA_AYUDA = 'escuchar-ayuda';
const ID_DE_SIN_VOZ = 'escuchar-sin-voz';
const REGION_PREFERIDA = 'es';
const CALLADA_A_PROPOSITO = new Set(['canceled', 'interrupted']);
const PUNTO_MEDIO_ENTRE_PALABRAS = / · /g;
const PUNTO_MEDIO_ENTRE_CIFRAS = /(\d)·(?=\d)/g;
const ROTULOS = {
  parado: 'informe.escuchar',
  leyendo: 'informe.escuchar.pausar',
  'en-pausa': 'informe.escuchar.seguir',
};

/** @typedef {keyof typeof ROTULOS} EstadoDeLaLectura */
/**
 * @typedef {{ boton: HTMLButtonElement, parar: HTMLButtonElement, ayuda: HTMLElement, sinVoz: HTMLElement }} Controles
 */

function haySintesisDeVoz() {
  return 'speechSynthesis' in globalThis && typeof SpeechSynthesisUtterance === 'function';
}

/**
 * @param {string} etiqueta
 * @returns {string}
 */
function normalizarEtiqueta(etiqueta) {
  return etiqueta.replace('_', '-');
}

/**
 * @param {string} etiqueta
 * @returns {string[]}
 */
function partesDeLaEtiqueta(etiqueta) {
  return normalizarEtiqueta(etiqueta).toLowerCase().split('-');
}

/**
 * @param {readonly SpeechSynthesisVoice[]} voces
 * @param {string} lengua
 * @returns {SpeechSynthesisVoice | null}
 */
function vozDelDispositivo(voces, lengua) {
  const buscada = partesDeLaEtiqueta(lengua)[0];
  const locales = voces
    .map((voz) => ({ voz, partes: partesDeLaEtiqueta(voz.lang) }))
    .filter(({ voz, partes }) => voz.localService && partes[0] === buscada);
  const deEspana = locales.find(({ partes }) => partes[1] === REGION_PREFERIDA);
  return (deEspana ?? locales.find(({ voz }) => voz.default) ?? locales[0])?.voz ?? null;
}

/** @param {string} texto */
function paraDecir(texto) {
  return texto.replace(PUNTO_MEDIO_ENTRE_PALABRAS, ', ').replace(PUNTO_MEDIO_ENTRE_CIFRAS, '$1/');
}

/**
 * @param {Fragmento} fragmento
 * @param {readonly SpeechSynthesisVoice[]} voces
 * @param {SpeechSynthesisVoice} delInforme
 * @returns {SpeechSynthesisUtterance}
 */
function fraseDe(fragmento, voces, delInforme) {
  const frase = new SpeechSynthesisUtterance(paraDecir(fragmento.texto));
  frase.voice = vozDelDispositivo(voces, fragmento.idioma) ?? delInforme;
  frase.lang = normalizarEtiqueta(frase.voice.lang);
  return frase;
}

class LecturaEnVoz {
  /** @type {EstadoDeLaLectura} */
  #estado = 'parado';
  #indice = 0;
  #turno = 0;
  /** @type {Fragmento[]} */
  #fragmentos = [];
  /** @type {SpeechSynthesisVoice[]} */
  #voces = [];
  /**
   * @type {SpeechSynthesisUtterance | null}
   */
  #enCurso = null;
  /** @type {HTMLElement} */
  #informe;
  /** @type {Idioma} */
  #idioma;
  /** @type {{ alCambiar: (estado: EstadoDeLaLectura) => void, alFallar: () => void }} */
  #avisos;

  /**
   * @param {HTMLElement} informe
   * @param {Idioma} idioma
   * @param {{ alCambiar: (estado: EstadoDeLaLectura) => void, alFallar: () => void }} avisos
   */
  constructor(informe, idioma, avisos) {
    this.#informe = informe;
    this.#idioma = idioma;
    this.#avisos = avisos;
  }

  /** @returns {EstadoDeLaLectura} */
  get estado() {
    return this.#estado;
  }

  escuchar() {
    this.#fragmentos = fragmentosDe(this.#informe);
    this.#voces = speechSynthesis.getVoices();
    this.#indice = 0;
    this.#leer();
  }

  pausar() {
    this.#callar();
    this.#cambiar('en-pausa');
  }

  seguir() {
    this.#leer();
  }

  parar() {
    if (this.#estado !== 'parado') {
      this.#terminar();
    }
  }

  #leer() {
    const delInforme = vozDelDispositivo(this.#voces, this.#idioma);
    if (!delInforme) {
      this.#terminar();
      this.#avisos.alFallar();
      return;
    }
    this.#callar();
    this.#cambiar('leyendo');
    this.#decir(this.#turno, delInforme);
  }

  /**
   * @param {number} turno
   * @param {SpeechSynthesisVoice} delInforme
   */
  #decir(turno, delInforme) {
    const fragmento = this.#fragmentos[this.#indice];
    if (!fragmento) {
      this.#terminar();
      return;
    }
    const frase = fraseDe(fragmento, this.#voces, delInforme);
    frase.addEventListener('end', () => {
      if (turno !== this.#turno || frase !== this.#enCurso) {
        return;
      }
      this.#indice += 1;
      this.#decir(turno, delInforme);
    });
    frase.addEventListener('error', ({ error }) => {
      if (turno !== this.#turno || CALLADA_A_PROPOSITO.has(error)) {
        return;
      }
      this.#terminar();
      this.#avisos.alFallar();
    });
    this.#enCurso = frase;
    speechSynthesis.speak(frase);
  }

  #callar() {
    this.#turno += 1;
    this.#enCurso = null;
    speechSynthesis.cancel();
  }

  #terminar() {
    this.#callar();
    this.#indice = 0;
    this.#cambiar('parado');
  }

  /** @param {EstadoDeLaLectura} estado */
  #cambiar(estado) {
    this.#estado = estado;
    this.#avisos.alCambiar(estado);
  }
}

/**
 * @param {Element} borrar
 * @param {Element} marcaFinal
 * @returns {Controles}
 */
function crearControles(borrar, marcaFinal) {
  const boton = crear('button', { type: 'button', className: 'secundaria', id: ID_DEL_BOTON, hidden: true });
  const parar = crear('button', { type: 'button', className: 'secundaria', id: ID_DE_PARAR, hidden: true });
  const ayuda = crear('p', { className: 'ayuda-de-accion', id: ID_DE_LA_AYUDA, hidden: true });
  const sinVoz = crear('p', { className: 'ayuda-de-accion', id: ID_DE_SIN_VOZ, hidden: true });
  boton.setAttribute('aria-describedby', ID_DE_LA_AYUDA);
  borrar.before(boton, parar);
  marcaFinal.before(ayuda, sinVoz);
  escribir(parar, traducible('informe.escuchar.parar'));
  escribir(ayuda, traducible('informe.escuchar.ayuda'));
  return { boton, parar, ayuda, sinVoz };
}

/**
 * @param {Controles} controles
 * @param {Idioma} idioma
 */
function ofrecer({ boton, ayuda, sinVoz }, idioma) {
  const voces = speechSynthesis.getVoices();
  const hayVoz = vozDelDispositivo(voces, idioma) !== null;
  boton.hidden = !hayVoz;
  ayuda.hidden = !hayVoz;
  sinVoz.hidden = hayVoz || voces.length === 0;
  const lengua = traducible(`comun.idioma.nombre.${idioma}`);
  if (!sinVoz.hidden) {
    escribir(sinVoz, traducible('informe.escuchar.sin-voz', { lengua }));
  }
}

/**
 * @param {Controles} controles
 * @param {EstadoDeLaLectura} estado
 */
function pintar({ boton, parar }, estado) {
  escribir(boton, traducible(ROTULOS[estado]));
  const conElFoco = document.activeElement === parar;
  parar.hidden = estado === 'parado';
  if (parar.hidden && conElFoco) {
    boton.focus();
  }
}

/** @param {Controles} controles @param {LecturaEnVoz} lectura */
function retirar(controles, lectura) {
  lectura.parar();
  for (const elemento of Object.values(controles)) {
    elemento.remove();
  }
}

/**
 * @param {Element} raiz
 * @param {AbortSignal} signal
 * @returns {void}
 */
export function prepararEscucha(raiz, signal) {
  const informe = informeDe(raiz);
  const idioma = informe?.getAttribute('lang');
  const borrar = raiz.querySelector('#borrar');
  const marcaFinal = raiz.querySelector('.marca-final');
  if (signal.aborted || !haySintesisDeVoz() || !informe || !esIdioma(idioma) || !borrar || !marcaFinal) {
    return;
  }
  const controles = crearControles(borrar, marcaFinal);
  const estado = raiz.querySelector('#estado');
  const lectura = new LecturaEnVoz(informe, idioma, {
    alCambiar: (nuevo) => pintar(controles, nuevo),
    alFallar: () => {
      if (estado instanceof HTMLElement) {
        escribir(estado, traducible('informe.escuchar.fallo'));
      }
    },
  });
  const alPulsar = {
    parado: () => lectura.escuchar(),
    leyendo: () => lectura.pausar(),
    'en-pausa': () => lectura.seguir(),
  };
  const parar = () => lectura.parar();
  pintar(controles, 'parado');
  ofrecer(controles, idioma);
  controles.boton.addEventListener('click', () => alPulsar[lectura.estado](), { signal });
  controles.parar.addEventListener('click', parar, { signal });
  const alCambiarLasVoces = () => {
    if (lectura.estado === 'parado') {
      ofrecer(controles, idioma);
    }
  };
  speechSynthesis.addEventListener('voiceschanged', alCambiarLasVoces, { signal });
  window.addEventListener('pagehide', parar, { signal });
  signal.addEventListener('abort', () => retirar(controles, lectura), { once: true });
}
