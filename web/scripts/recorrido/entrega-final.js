import { crear, porId } from '../dom.js';
import { consultarEncuestaAbierta, ENLACE_ENCUESTA_ABIERTA } from '../encuesta-abierta.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { cerrarAvisoDeEncuesta, enlaceDeLaEncuesta, invitacionGuardada, marcarAvisoDeEncuesta } from '../invitacion.js';
import { seccionDisponible } from '../secciones.js';
import { conVersiones } from '../textos.js';
import { EVENTO_PENSANDO, faroEstaPensando } from './conversacion.js';
import { colocarVueltaADocumentos } from './panel-documento.js';

const TITULO = conVersiones({ es: 'Tus documentos', ca: 'Els teus documents' });
const VOLVER = conVersiones({ es: 'Volver a mis documentos', ca: 'Tornar als meus documents' });
const TAREAS = conVersiones({ es: 'Volver a las tareas', ca: 'Tornar a les tasques' });
const REPETIR = conVersiones({ es: 'Volver a realizar el recorrido', ca: 'Tornar a fer el recorregut' });
const ENCUESTA_TITULO = conVersiones({ es: '¿Te ha servido Faro?', ca: 'T’ha estat útil Faro?' });
const ENCUESTA_TARJETA = conVersiones({ es: 'Continúa a la encuesta', ca: 'Continua a l’enquesta' });
const ENCUESTA_TEXTO = conVersiones({
  es: 'Cuéntanos qué te ha parecido Faro. La encuesta es anónima y lleva unos 2 minutos.',
  ca: 'Explica’ns què t’ha semblat Faro. L’enquesta és anònima i dura uns 2 minuts.',
});
const DOCUMENTOS_PRIMERO = conVersiones({
  es: 'Mirar primero los documentos',
  ca: 'Mirar primer els documents',
});
const ENCUESTA_BOTON = conVersiones({ es: 'Responder la encuesta', ca: 'Respondre l’enquesta' });
const ENCUESTA_NOMBRE = conVersiones({
  es: 'Responder la encuesta (se abre en otra pestaña)',
  ca: 'Respondre l’enquesta (s’obre en una altra pestanya)',
});

export function limpiarEntregaFinal() {
  cerrarAvisoDeEncuesta();
  delete document.body.dataset.entrega;
  document.querySelector('.rc-entrega-final')?.classList.remove('rc-entrega-final');
  document.querySelector('.rc-entrega-titulo')?.remove();
  document.querySelector('.rc-entrega-acciones')?.remove();
  document.querySelector('.rc-entrega-encuesta')?.remove();
  document.getElementById('volver-documentos')?.remove();
}

/** @param {string} enlace */
function botonDeEncuesta(enlace) {
  const boton = escribir(
    crear('a', {
      className: 'rc-boton-principal',
      href: enlace,
      target: '_blank',
      rel: 'noopener',
    }),
    ENCUESTA_BOTON,
  );
  escribirAtributo(boton, 'aria-label', ENCUESTA_NOMBRE);
  return boton;
}

/** @param {string} enlace @param {boolean} abierta @param {HTMLElement} titulo */
function mostrarAviso(enlace, abierta, titulo) {
  const seguir = botonDeEncuesta(enlace);
  const documentos = escribir(
    crear('button', { type: 'button', className: 'rc-boton-secundario', autofocus: true }),
    DOCUMENTOS_PRIMERO,
  );
  const dialogo = crear(
    'dialog',
    { className: 'rc-dialogo rc-encuesta-dialogo' },
    escribir(crear('h2', { id: 'rc-encuesta-titulo' }), ENCUESTA_TITULO),
    escribir(crear('p', { id: 'rc-encuesta-descripcion' }), ENCUESTA_TEXTO),
    crear('div', { className: 'rc-dialogo-acciones' }, documentos, seguir),
  );
  if (typeof dialogo.showModal !== 'function' || !marcarAvisoDeEncuesta(abierta)) {
    return;
  }
  dialogo.setAttribute('aria-labelledby', 'rc-encuesta-titulo');
  dialogo.setAttribute('aria-describedby', 'rc-encuesta-descripcion');
  const cerrar = () => dialogo.close();
  const comprobarVisibilidad = () => {
    if (!abierta && !seccionDisponible('encuesta')) {
      cerrar();
    }
  };
  documentos.addEventListener('click', cerrar);
  seguir.addEventListener('click', cerrar);
  document.addEventListener('faro-secciones', comprobarVisibilidad);
  dialogo.addEventListener(
    'close',
    () => {
      document.removeEventListener('faro-secciones', comprobarVisibilidad);
      dialogo.remove();
      if (titulo.isConnected) {
        titulo.focus({ preventScroll: true });
      }
    },
    { once: true },
  );
  document.body.append(dialogo);
  dialogo.showModal();
}

/** @param {HTMLElement} carpeta @param {HTMLElement} titulo @param {string} enlace @param {boolean} abierta */
function ofrecerEncuesta(carpeta, titulo, enlace, abierta) {
  const acciones = carpeta.querySelector('.rc-entrega-acciones');
  if (carpeta.querySelector('.rc-entrega-titulo') !== titulo || !acciones) {
    return;
  }
  acciones.before(
    crear(
      'section',
      { className: 'rc-entrega-encuesta' },
      escribir(crear('h3', {}), ENCUESTA_TARJETA),
      escribir(crear('p', { className: 'rc-entrega-encuesta-texto' }), ENCUESTA_TEXTO),
      botonDeEncuesta(enlace),
    ),
  );
  mostrarAviso(enlace, abierta, titulo);
}

/** @param {HTMLElement} mensaje @param {HTMLElement} carpeta */
function mostrar(mensaje, carpeta) {
  limpiarEntregaFinal();
  mensaje.classList.add('rc-entrega-final');
  const titulo = escribir(crear('h2', { className: 'rc-entrega-titulo', tabIndex: -1 }), TITULO);
  carpeta.prepend(titulo);
  const tareas = escribir(crear('button', { type: 'button', className: 'rc-boton-secundario' }), TAREAS);
  tareas.dataset.volver = '3';
  const repetir = escribir(crear('button', { type: 'button', className: 'rc-boton-secundario' }), REPETIR);
  repetir.setAttribute('data-nueva-conversacion', '');
  const invitacion = invitacionGuardada();
  carpeta.append(crear('div', { className: 'rc-entrega-acciones' }, tareas, repetir));
  const volver = escribir(
    crear('button', { type: 'button', id: 'volver-documentos', className: 'rc-boton-secundario' }),
    VOLVER,
  );
  volver.addEventListener('click', () => {
    document.body.dataset.informe = 'oculto';
    porId('paso-4').hidden = true;
    titulo.focus({ preventScroll: true });
  });
  porId('paso-4').prepend(volver);
  colocarVueltaADocumentos('informe');
  document.body.dataset.entrega = 'final';
  porId('rc-conversacion').scrollTo(0, 0);
  titulo.focus({ preventScroll: true });
  if (invitacion === null) {
    void consultarEncuestaAbierta().then((disponible) => {
      if (disponible) {
        ofrecerEncuesta(carpeta, titulo, ENLACE_ENCUESTA_ABIERTA, true);
      }
    });
  } else if (seccionDisponible('encuesta')) {
    ofrecerEncuesta(carpeta, titulo, enlaceDeLaEncuesta(invitacion), false);
  }
}

/**
 * @param {{ mensaje: HTMLElement, carpeta: HTMLElement, signal: AbortSignal, cursos: number | null, hojaLista: boolean, sinEstimar: unknown[] }} opciones
 */
export function prepararEntregaFinal({ mensaje, carpeta, signal, cursos, hojaLista, sinEstimar }) {
  if (cursos === null || !hojaLista || sinEstimar.length !== 0) {
    return;
  }
  const quitar = () => {
    document.removeEventListener(EVENTO_PENSANDO, comprobar);
    signal.removeEventListener('abort', quitar);
  };
  const comprobar = () => {
    if (signal.aborted) {
      quitar();
    } else if (!faroEstaPensando()) {
      quitar();
      if (mensaje.isConnected && document.body.dataset.paso === '4') {
        mostrar(mensaje, carpeta);
      }
    }
  };
  document.addEventListener(EVENTO_PENSANDO, comprobar);
  signal.addEventListener('abort', quitar, { once: true });
  comprobar();
}
