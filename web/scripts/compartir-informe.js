import { crear } from './dom.js';
import { escribir } from './idioma.js';
import { comoTexto, fragmentosDe, informeDe } from './lectura-del-informe.js';
import { traducible } from './textos.js';

const NOMBRE_DEL_ARCHIVO = 'informe-de-faro.txt';
const TIPO_DEL_ARCHIVO = 'text/plain';
const ID_BOTON = 'compartir';
const ID_AYUDA = 'compartir-ayuda';

function hayWebShare() {
  return typeof navigator.share === 'function';
}

/**
 * @param {HTMLElement} informe
 * @returns {ShareData}
 */
function datosParaCompartir(informe) {
  const titulo = informe.dataset.tituloPdf ?? '';
  const portada = informe.querySelector('.portada');
  const resumen = `${titulo}\n\n${comoTexto(portada ? fragmentosDe(portada) : [])}`;
  const entero = `${titulo}\n\n${comoTexto(fragmentosDe(informe))}`;
  const datos = { title: titulo, text: resumen };
  const conArchivo = { ...datos, files: [new File([entero], NOMBRE_DEL_ARCHIVO, { type: TIPO_DEL_ARCHIVO })] };
  return typeof navigator.canShare === 'function' && navigator.canShare(conArchivo) ? conArchivo : datos;
}

/**
 * @param {HTMLElement} informe
 * @param {Element | null} estado
 * @param {AbortSignal} signal
 * @returns {Promise<void>}
 */
async function compartir(informe, estado, signal) {
  try {
    await navigator.share(datosParaCompartir(informe));
  } catch (error) {
    if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      return;
    }
    if (estado instanceof HTMLElement) {
      escribir(estado, traducible('informe.compartir.fallo'));
    }
  }
}

/**
 * @param {Element} raiz
 * @param {AbortSignal} signal
 * @returns {void}
 */
export function prepararCompartir(raiz, signal) {
  const informe = informeDe(raiz);
  const borrar = raiz.querySelector('#borrar');
  const marcaFinal = raiz.querySelector('.marca-final');
  if (signal.aborted || !hayWebShare() || !informe || !borrar || !marcaFinal) {
    return;
  }
  const boton = crear('button', { type: 'button', className: 'secundaria', id: ID_BOTON });
  const ayuda = crear('p', { className: 'ayuda-de-accion', id: ID_AYUDA });
  boton.setAttribute('aria-describedby', ID_AYUDA);
  borrar.before(boton);
  marcaFinal.before(ayuda);
  escribir(boton, traducible('informe.compartir'));
  escribir(ayuda, traducible('informe.compartir.ayuda'));
  let abierto = false;
  const alPulsar = () => {
    if (abierto) {
      return;
    }
    abierto = true;
    void compartir(informe, raiz.querySelector('#estado'), signal).finally(() => {
      abierto = false;
    });
  };
  boton.addEventListener('click', alPulsar, { signal });
  signal.addEventListener(
    'abort',
    () => {
      boton.remove();
      ayuda.remove();
    },
    { once: true },
  );
}
