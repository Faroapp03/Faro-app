import { TEXTOS_FORMACION as CA } from '../../idiomas/ca/formacion.js';
import { TEXTOS_FORMACION as ES } from '../../idiomas/es/formacion.js';
import { antesDelLimitePublicado } from '../../recursos/catalogo-cursos/lector.js';
import { crear, porId } from '../dom.js';
import { abrirQrDeHoja } from '../otro-dispositivo/dialogo.js';
import { CodigoNoValido } from '../otro-dispositivo/formato.js';
import { codificarHoja } from '../otro-dispositivo/formato-hoja.js';
import { planDelCodigo } from '../otro-dispositivo/recibir-hoja.js';
import { traducible } from '../textos.js';
import { decirFaro } from './conversacion.js';
import { estado } from './estado.js';
import { imprimir } from './impresion.js';
import { irA, PASO_INFORME } from './navegacion.js';
import { botonQr, colocarVueltaADocumentos, panelDeLaHoja } from './panel-documento.js';
import { crearDocumentoDelPlan } from './plan-formacion/documento.js';

/** @import { HojaConfirmada } from './estado.js' */
/** @import { PlanElegido } from './plan-formacion/contrato.js' */
const CONTENEDOR = 'hoja-de-ruta';
/** @type {WeakMap<Element, PlanElegido>} */
const planesPorDocumento = new WeakMap();

/** @param {HojaConfirmada} confirmada @returns {HTMLElement} */
export function crearDocumentoDeLaHoja(confirmada) {
  return crearDocumentoDelPlan(confirmada.plan);
}
export function pintarDocumentoDeLaHoja() {
  if (!estado.hojaDeRuta) {
    throw new Error('No hay hoja de formación confirmada');
  }
  pintarPlanDeLaHoja(estado.hojaDeRuta.plan);
}

/** @param {PlanElegido} plan */
export function pintarPlanDeLaHoja(plan) {
  const host = porId(CONTENEDOR);
  const volver = host.querySelector('#volver-documentos');
  if (volver) {
    porId('paso-4').prepend(volver);
  }
  const documento = crearDocumentoDelPlan(plan);
  planesPorDocumento.set(documento, plan);
  const panel = panelDeLaHoja(() => imprimir('hoja'));
  const codigo = codificarHoja(plan);
  if (codigo) {
    const qr = botonQr('pasar-hoja');
    qr.addEventListener('click', () => abrirQrDeHoja(codigo));
    panel.querySelector('.acciones')?.append(qr);
  }
  host.replaceChildren(panel, documento);
  if (volver) {
    colocarVueltaADocumentos(CONTENEDOR);
  }
}
/**
 * @param {PlanElegido} plan
 * @param {number} ahora
 */
export function planVigenteAlImprimir(plan, ahora) {
  return (
    Number.isSafeInteger(ahora) &&
    ahora >= Date.parse(plan.confirmadoEl) &&
    plan.elecciones.every((opcion) => antesDelLimitePublicado(opcion.oferta, ahora))
  );
}
/**
 * @returns {boolean}
 */
export function prepararHojaParaImprimir() {
  const host = document.getElementById(CONTENEDOR);
  const documento = host?.querySelector('.hd');
  const plan = documento ? planesPorDocumento.get(documento) : undefined;
  document.documentElement.classList.remove('formacion-no-imprimible');
  document.getElementById('hd-error-impresion')?.remove();
  if (!plan || !host) {
    return false;
  }
  const ahora = Date.now();
  if (planVigenteAlImprimir(plan, ahora)) {
    return true;
  }
  document.documentElement.classList.add('formacion-no-imprimible');
  const aviso = crear('p', {
    className: 'hd-error-impresion',
    textContent: (plan.idioma === 'ca' ? CA : ES)['formacion.doc.expirada'],
  });
  aviso.id = 'hd-error-impresion';
  aviso.setAttribute('role', 'alert');
  host.prepend(aviso);
  aviso.tabIndex = -1;
  aviso.focus();
  return false;
}
export function irALaHoja() {
  irA(PASO_INFORME);
  const vista = porId('paso-4');
  vista.dataset.vista = 'hoja';
  colocarVueltaADocumentos(CONTENEDOR);
  const titulo = vista.querySelector('#hd-titulo');
  vista.scrollIntoView({ block: 'start' });
  if (titulo instanceof HTMLElement) {
    titulo.tabIndex = -1;
    titulo.focus({ preventScroll: true });
  }
}

/** @param {string} codigo @param {AbortSignal} signal */
export async function abrirHojaRecibida(codigo, signal) {
  try {
    const plan = await planDelCodigo(codigo, signal);
    signal.throwIfAborted();
    pintarPlanDeLaHoja(plan);
    document.body.dataset.conversacion = 'empezada';
    irALaHoja();
  } catch (error) {
    if (!signal.aborted) {
      if (!(error instanceof CodigoNoValido)) {
        console.error(error);
      }
      decirFaro(traducible('recorrido.pasar.hoja-fallo'), { tipo: 'nota' });
    }
  }
}
