import { dibujoDelQr } from '../codigo-qr.js';
import { crear, porId, pulsaFuera } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { botonQr } from '../recorrido/panel-documento.js';
import { traducible } from '../textos.js';
import { CodigoNoValido, codificar, enlaceConCodigo } from './formato.js';

/** @import { Resultado } from './formato.js' */
/** @import { Ocupacion, Tarea } from '../recorrido/estado.js' */

const DIALOGO = 'dialogo-pasar';

/**
 * @type {string | null}
 */
let codigoParaPasar = null;
let conectado = false;
/**
 * @type {HTMLElement | SVGElement | null}
 */
let quienAbrio = null;

/** @returns {HTMLDialogElement | null} */
function elDialogo() {
  const dialogo = document.getElementById(DIALOGO);
  return dialogo instanceof HTMLDialogElement ? dialogo : null;
}

/**
 * @param {Resultado} paraPasar
 * @returns {string | null}
 */
function codigoDe(paraPasar) {
  if (!paraPasar.tareas.length) {
    return null;
  }
  try {
    return codificar(paraPasar);
  } catch (error) {
    if (!(error instanceof CodigoNoValido)) {
      throw error;
    }
    return null;
  }
}

/** @param {boolean} visibles */
function verEntradas(visibles) {
  for (const entrada of document.querySelectorAll('[data-pasar-entrada]')) {
    if (entrada instanceof HTMLElement) {
      entrada.hidden = !visibles;
    }
  }
}

/** @param {string} enlace */
function pintarQr(enlace) {
  const svg = porId('pasar-qr').querySelector('svg');
  const fondo = svg?.querySelector('rect');
  const modulos = svg?.querySelector('path');
  if (!svg || !fondo || !modulos) {
    throw new Error('#pasar-qr no tiene su <svg> con su <rect> y su <path>');
  }
  const { lado, trazado } = enlace ? dibujoDelQr(enlace) : { lado: 1, trazado: '' };
  svg.setAttribute('viewBox', `0 0 ${lado} ${lado}`);
  fondo.setAttribute('width', String(lado));
  fondo.setAttribute('height', String(lado));
  modulos.setAttribute('d', trazado);
}

/** @param {string|null} [codigo] @param {boolean} [hoja] */
function abrir(codigo = codigoParaPasar, hoja = false) {
  if (!codigo) {
    return;
  }
  const enfocado = document.activeElement;
  quienAbrio = enfocado instanceof HTMLElement || enfocado instanceof SVGElement ? enfocado : null;
  const enlace = enlaceConCodigo(location.href, codigo);
  escribir(porId('t-dialogo-pasar'), traducible(hoja ? 'recorrido.pasar.hoja-titulo' : 'recorrido.pasar.titulo'));
  escribir(porId('pasar-aviso'), traducible(hoja ? 'recorrido.pasar.hoja-aviso' : 'recorrido.pasar.aviso'));
  escribirAtributo(
    porId('pasar-qr'),
    'aria-label',
    traducible(hoja ? 'recorrido.pasar.hoja-qr' : 'recorrido.pasar.qr'),
  );
  pintarQr(enlace);
  porId('pasar-enlace', HTMLInputElement).value = enlace;
  porId('pasar-estado').textContent = '';
  porId(DIALOGO, HTMLDialogElement).showModal();
}

async function copiar() {
  const campo = porId('pasar-enlace', HTMLInputElement);
  try {
    await navigator.clipboard.writeText(campo.value);
    escribir(porId('pasar-estado'), traducible('recorrido.pasar.copiado'));
  } catch {
    campo.select();
    escribir(porId('pasar-estado'), traducible('recorrido.pasar.seleccionado'));
  }
}

/**
 * @param {HTMLDialogElement} dialogo
 * @param {KeyboardEvent} evento
 */
function atraparElFoco(dialogo, evento) {
  if (evento.key !== 'Tab') {
    return;
  }
  const controles = [...dialogo.querySelectorAll('button, input')];
  const [primero, ultimo] = [controles[0], controles.at(-1)];
  const salta = evento.shiftKey ? document.activeElement === primero : document.activeElement === ultimo;
  if (!salta) {
    return;
  }
  evento.preventDefault();
  const destino = evento.shiftKey ? ultimo : primero;
  if (destino instanceof HTMLElement) {
    destino.focus();
  }
}

function iniciarPasar() {
  const dialogo = elDialogo();
  if (!dialogo || conectado) {
    return;
  }
  conectado = true;
  document.addEventListener('click', (evento) => {
    const destino = evento.target;
    if (destino instanceof Element && destino.closest('[data-pasar-dispositivo]')) {
      abrir();
    }
  });
  porId('pasar-copiar').addEventListener('click', () => void copiar());
  porId('cerrar-pasar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('click', (evento) => {
    if (pulsaFuera(dialogo, evento)) {
      dialogo.close();
    }
  });
  dialogo.addEventListener('keydown', (evento) => atraparElFoco(dialogo, evento));
  dialogo.addEventListener('close', () => {
    pintarQr('');
    porId('pasar-enlace', HTMLInputElement).value = '';
    quienAbrio?.focus();
    quienAbrio = null;
  });
}

/**
 * @param {Tarea} tarea
 * @returns {NonNullable<Tarea['tiempo']>}
 */
function tiempoQueViaja(tarea) {
  if (!tarea.tiempo) {
    throw new TypeError('Una tarea oficial sin tiempo no puede pasar a otro dispositivo.');
  }
  return tarea.tiempo;
}

/**
 * @param {Pick<Ocupacion, 'isco08' | 'esco' | 'isco08Secundario'>} ocupacion
 * @param {Tarea[]} tareas
 * @param {{ idioma: 'es' | 'ca', fecha: string, sinIa?: boolean, propuestoPorIa?: boolean }} opciones
 * @returns {Resultado}
 */
export function resultadoDelRecorrido(ocupacion, tareas, { idioma, fecha, sinIa, propuestoPorIa }) {
  const oficiales = tareas.filter((tarea) => tarea.oficial);
  return {
    idioma,
    isco08: ocupacion.isco08,
    ...(ocupacion.esco ? { ocupacionEsco: ocupacion.esco } : {}),
    ...(ocupacion.isco08Secundario ? { isco08Secundario: ocupacion.isco08Secundario } : {}),
    ...(propuestoPorIa ? { grupoPropuestoPorIa: true } : {}),
    ...(sinIa ? { sinIa: true } : {}),
    fecha,
    tareas: oficiales.map((tarea) => ({ tareaOit: String(tarea.oficial), tiempo: tiempoQueViaja(tarea) })),
    sinViajar: tareas.length - oficiales.length,
  };
}

/**
 * @param {Resultado} paraPasar
 */
export function ofrecerPasar(paraPasar) {
  iniciarPasar();
  codigoParaPasar = codigoDe(paraPasar);
  const acciones = document.querySelector('#informe .rc-panel-documento .acciones');
  if (acciones && !acciones.querySelector('#pasar-al-final')) {
    const boton = botonQr('pasar-al-final');
    boton.dataset.pasarEntrada = '';
    boton.dataset.pasarDispositivo = '';
    acciones.querySelector('#imprimir')?.after(boton);
  }
  verEntradas(codigoParaPasar !== null);
}

export function retirarPasar() {
  codigoParaPasar = null;
  verEntradas(false);
  const dialogo = elDialogo();
  if (dialogo?.open) {
    dialogo.close();
  }
}

/** @param {string} codigo */
export function abrirQrDeHoja(codigo) {
  iniciarPasar();
  abrir(codigo, true);
}

/** @param {'informe'|'plan'} documento @param {string|null} [codigo] */
export function qrDelDocumento(documento, codigo = codigoParaPasar) {
  if (!codigo) {
    return null;
  }
  const hoja = documento === 'plan';
  const ns = 'http://www.w3.org/2000/svg';
  const { lado, trazado } = dibujoDelQr(enlaceConCodigo(location.href, codigo));
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${lado} ${lado}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('shape-rendering', 'crispEdges');
  const fondo = document.createElementNS(ns, 'rect');
  fondo.setAttribute('width', String(lado));
  fondo.setAttribute('height', String(lado));
  fondo.setAttribute('fill', '#fff');
  const modulos = document.createElementNS(ns, 'path');
  modulos.setAttribute('fill', '#14202c');
  modulos.setAttribute('d', trazado);
  svg.append(fondo, modulos);
  const control = crear('button', { type: 'button', className: 'rc-doc-qr' });
  escribirAtributo(
    control,
    'aria-label',
    traducible(hoja ? 'recorrido.documento.escanear-hoja' : 'recorrido.documento.escanear-informe'),
  );
  control.append(svg, escribir(crear('span'), traducible('recorrido.documento.escanear')));
  control.addEventListener('click', () => {
    iniciarPasar();
    abrir(codigo, hoja);
  });
  return control;
}

export { dibujoDelQr };
