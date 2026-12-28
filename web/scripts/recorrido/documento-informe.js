import { crear, porId } from '../dom.js';
import { escribir } from '../idioma.js';
import { traducible } from '../textos.js';
import { formatearNumero } from './formato.js';
import { imprimir } from './impresion.js';
import { irA, PASO_INFORME } from './navegacion.js';
import { colocarVueltaADocumentos } from './panel-documento.js';

/** @import { Parte } from '../textos.js' */

const SELECTOR_DE_HOJA = 'section.hoja';
const LINEAS_POR_HOJA = 8;

/** @returns {number} */
export function hojasDelInforme() {
  return document.getElementById('informe')?.querySelectorAll(SELECTOR_DE_HOJA).length ?? 0;
}

/** @param {number} hojas */
function cuantasHojas(hojas) {
  return hojas === 1
    ? traducible('recorrido.documento.hoja')
    : traducible('recorrido.documento.hojas', { numero: formatearNumero(hojas) });
}

/** @param {number} hojas */
function vistaPrevia(hojas) {
  const miniaturas = Array.from({ length: hojas }, () =>
    crear('div', { className: 'rc-doc-hoja' }, ...Array.from({ length: LINEAS_POR_HOJA }, () => crear('i'))),
  );
  const vista = crear('div', { className: 'rc-doc-vista' }, ...miniaturas);
  vista.setAttribute('aria-hidden', 'true');
  return vista;
}

function irAlInforme() {
  irA(PASO_INFORME);
  const informe = porId('paso-4');
  delete informe.dataset.vista;
  colocarVueltaADocumentos('informe');
  /** @type {HTMLElement | null} */
  const titulo = informe.querySelector('#titulo');
  informe.scrollIntoView({ block: 'start' });
  titulo?.setAttribute('tabindex', '-1');
  titulo?.focus({ preventScroll: true });
}

function imprimirSoloElInforme() {
  imprimir('informe');
}

function acciones() {
  const leer = escribir(
    crear('a', { className: 'rc-boton-principal', href: '#paso-4' }),
    traducible('recorrido.documento.leer'),
  );
  leer.addEventListener('click', (evento) => {
    evento.preventDefault();
    irAlInforme();
  });
  const guardar = escribir(
    crear('button', { type: 'button', className: 'rc-boton-secundario' }),
    traducible('recorrido.documento.imprimir'),
  );
  guardar.addEventListener('click', imprimirSoloElInforme);
  return crear('div', { className: 'rc-doc-acciones' }, leer, guardar);
}

/**
 * @param {HTMLElement} mensaje
 * @param {Parte | null} ocupacion
 * @returns {void}
 */
export function mostrarDocumentoDelInforme(mensaje, ocupacion) {
  const documento = crearDocumentoDelInforme(ocupacion);
  if (documento) {
    mensaje.querySelector('.rc-texto')?.append(documento);
  }
}

/**
 * @param {Parte | null} ocupacion
 * @returns {HTMLElement | null}
 */
export function crearDocumentoDelInforme(ocupacion) {
  const hojas = hojasDelInforme();
  if (!hojas) {
    return null;
  }
  const detalle = crear(
    'span',
    {},
    escribir(crear('span'), cuantasHojas(hojas)),
    ...(ocupacion ? [document.createTextNode(' · '), escribir(crear('span'), ocupacion)] : []),
  );
  const icono = crear('span', { className: 'rc-doc-icono', textContent: 'A4' });
  icono.setAttribute('aria-hidden', 'true');
  const cabeza = crear(
    'div',
    { className: 'rc-doc-cabeza' },
    icono,
    crear('div', {}, escribir(crear('strong'), traducible('recorrido.documento.titulo')), detalle),
  );
  return crear('div', { className: 'rc-documento' }, cabeza, vistaPrevia(hojas), acciones());
}
