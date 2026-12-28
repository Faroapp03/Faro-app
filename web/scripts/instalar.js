import './sitio.js';
import { porId } from './dom.js';
import { alCambiarLaInstalacion, estadoDeLaInstalacion, instalar } from './instalacion.js';

/** @import { EstadoDeLaInstalacion } from './instalacion.js' */

const MARCAS = /** @type {const} */ ([
  ['Brave', 'brave'],
  ['Microsoft Edge', 'edge'],
  ['Google Chrome', 'chrome'],
]);

const zonaDelEstado = porId('instalar-estado');
const accion = porId('instalar-accion');
const nota = porId('instalar-nota');
const boton = porId('instalar-boton', HTMLButtonElement);
const pasos = porId('instalar-pasos');
const abierta = porId('instalar-abierta');
const instalada = porId('instalar-instalada');

/**
 * @returns {string[] | null}
 */
function marcasDelNavegador() {
  const datos = Reflect.get(navigator, 'userAgentData');
  if (typeof datos !== 'object' || datos === null) {
    return null;
  }
  const marcas = Reflect.get(datos, 'brands');
  return Array.isArray(marcas) ? marcas.map((marca) => String(Reflect.get(Object(marca), 'brand'))) : [];
}

function esChromium() {
  return marcasDelNavegador() !== null || 'onbeforeinstallprompt' in window || estadoDeLaInstalacion() === 'disponible';
}

/**
 * @returns {string | null}
 */
function navegadorConPasos() {
  if ('brave' in navigator) {
    return 'brave';
  }
  const marcas = marcasDelNavegador() ?? [];
  return MARCAS.find(([marca]) => marcas.includes(marca))?.[1] ?? null;
}

const conBoton = esChromium();
let pasosPedidos = !conBoton;

function elegirPasos() {
  const suyo = navegadorConPasos();
  for (const paso of pasos.querySelectorAll('[data-navegador]')) {
    if (paso instanceof HTMLElement) {
      paso.hidden = suyo !== null && paso.dataset.navegador !== suyo;
    }
  }
}

/**
 * @param {EstadoDeLaInstalacion} estado
 */
function mostrarEstado(estado) {
  const sinInstalar = estado === 'disponible' || estado === 'no-disponible';
  const tenia = boton.contains(document.activeElement);
  accion.hidden = !(conBoton && sinInstalar);
  nota.hidden = estado !== 'disponible';
  pasos.hidden = !(estado === 'no-disponible' && pasosPedidos);
  abierta.hidden = estado !== 'abierta';
  instalada.hidden = estado !== 'instalada';
  if (tenia && accion.hidden) {
    (abierta.hidden ? instalada : abierta).focus();
  }
}

function mostrarPasos() {
  pasosPedidos = true;
  mostrarEstado(estadoDeLaInstalacion());
  pasos.focus();
}

boton.addEventListener('click', async () => {
  if (estadoDeLaInstalacion() !== 'disponible') {
    mostrarPasos();
    return;
  }
  if ((await instalar()) === 'no-disponible') {
    mostrarPasos();
  }
});
elegirPasos();
mostrarEstado(estadoDeLaInstalacion());
alCambiarLaInstalacion(mostrarEstado);
zonaDelEstado.setAttribute('aria-live', 'polite');
