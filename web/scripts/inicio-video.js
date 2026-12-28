import './sitio.js';
import { alCambiarIdioma } from './idioma.js';
import { idiomaActual } from './textos.js';

const SUBTITULOS = Object.freeze({ es: 'Castellano', ca: 'Català' });
let intento = 0;

const enlace = /** @type {HTMLAnchorElement | null} */ (document.querySelector('.apertura-video'));
const dialogo = /** @type {HTMLDialogElement | null} */ (document.querySelector('#video-presentacion'));
const video = /** @type {HTMLVideoElement | null} */ (dialogo?.querySelector('video') ?? null);

if (enlace) {
  const castellano = enlace.href;
  const catalan = enlace.dataset.videoCa;
  const actualizarEnlace = () => {
    enlace.href = idiomaActual() === 'ca' && catalan ? catalan : castellano;
  };
  actualizarEnlace();
  alCambiarIdioma(actualizarEnlace);
}

/**
 * @param {HTMLVideoElement} reproductor
 * @param {'es' | 'ca'} idioma
 * @param {string} ruta
 */
function prepararIdioma(reproductor, idioma, ruta) {
  const pista = document.createElement('track');
  pista.kind = 'captions';
  pista.srclang = idioma;
  pista.label = SUBTITULOS[idioma];
  pista.src = `videos/faro-presentacion-${idioma}.vtt`;
  reproductor.replaceChildren(pista);
  reproductor.src = ruta;
}

/**
 * @param {HTMLVideoElement} reproductor
 * @param {number} apertura
 */
function reproducir(reproductor, apertura) {
  reproductor.play().catch((error) => {
    if (apertura !== intento || !dialogo?.open) {
      return;
    }
    if (
      !(error instanceof DOMException && ['NotAllowedError', 'AbortError', 'NotSupportedError'].includes(error.name))
    ) {
      throw error;
    }
  });
}

if (enlace && dialogo && video && typeof dialogo.showModal === 'function') {
  const cerrar = /** @type {HTMLButtonElement} */ (dialogo.querySelector('.video-cerrar'));
  enlace.addEventListener('click', (evento) => {
    if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) {
      return;
    }
    evento.preventDefault();
    intento += 1;
    prepararIdioma(video, idiomaActual() === 'ca' ? 'ca' : 'es', enlace.href);
    dialogo.showModal();
    reproducir(video, intento);
  });
  cerrar.addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('click', (evento) => {
    if (evento.target === dialogo) {
      dialogo.close();
    }
  });
  dialogo.addEventListener('close', () => {
    intento += 1;
    video.pause();
  });
}
