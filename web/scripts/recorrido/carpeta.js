import { crear } from '../dom.js';
import { escribir } from '../idioma.js';
import { traducible } from '../textos.js';
import { crearPensamientoEnCurso } from './conversacion.js';
import { irALaHoja } from './documento-hoja.js';
import { crearDocumentoDelInforme } from './documento-informe.js';
import { presentarDocumento } from './entrega-documentos.js';
import { formatearNumero } from './formato.js';
import { imprimir } from './impresion.js';

/** @import { Parte } from '../textos.js' */

/** @type {Set<HTMLElement>} */
const agentes = new Set();
/**
 * @type {Set<HTMLElement>}
 */
const frases = new Set();
let estadoDelAgente = /** @type {'trabajando' | 'hecho' | 'fallo'} */ ('trabajando');
let hojasDelAgente = 0;

/** @param {HTMLElement} elemento */
function soloVisible(elemento) {
  elemento.setAttribute('aria-hidden', 'true');
  return elemento;
}

/**
 * @param {{ texto: Parte, detalle?: Parte }[]} pasos
 * @param {{ empezado?: HTMLElement | null }} [opciones]
 * @returns {HTMLElement}
 */
export function crearPensamiento(pasos, opciones = {}) {
  return crearPensamientoEnCurso(
    pasos.map(({ texto }) => texto),
    opciones,
  );
}

function iconoDeDocumento() {
  return soloVisible(crear('span', { className: 'rc-agente-icono', textContent: 'A4' }));
}

/**
 * @returns {HTMLElement}
 */
export function crearTarjetaDelAgente() {
  const estado = escribir(crear('small', { className: 'rc-agente-estado' }), traducible('recorrido.agente.trabajando'));
  estado.setAttribute('role', 'status');
  const tarjeta = crear(
    'div',
    { className: 'rc-agente' },
    iconoDeDocumento(),
    crear(
      'span',
      { className: 'rc-agente-datos' },
      escribir(crear('strong'), traducible('recorrido.agente.titulo')),
      estado,
    ),
  );
  agentes.add(tarjeta);
  pintarTarjeta(tarjeta);
  return tarjeta;
}

/**
 * @returns {HTMLElement}
 */
export function crearFraseDelAgente() {
  const frase = crear('p');
  frases.add(frase);
  pintarFrase(frase);
  return frase;
}

/** @returns {Parte} */
function textoDeLaTarjeta() {
  if (estadoDelAgente === 'hecho') {
    return hojasDelAgente === 1
      ? traducible('recorrido.agente.terminado-una')
      : traducible('recorrido.agente.terminado', { numero: formatearNumero(hojasDelAgente) });
  }
  return traducible(estadoDelAgente === 'fallo' ? 'recorrido.agente.fallo' : 'recorrido.agente.trabajando');
}

/** @param {HTMLElement} tarjeta */
function pintarTarjeta(tarjeta) {
  tarjeta.dataset.estado = estadoDelAgente;
  const linea = tarjeta.querySelector('.rc-agente-estado');
  if (linea) {
    escribir(/** @type {HTMLElement} */ (linea), textoDeLaTarjeta());
  }
}

/** @param {HTMLElement} frase */
function pintarFrase(frase) {
  /** @type {Record<typeof estadoDelAgente, string>} */
  const claves = {
    trabajando: 'recorrido.agente.preparando',
    hecho: 'recorrido.agente.listo',
    fallo: 'recorrido.agente.sin-terminar',
  };
  escribir(frase, traducible(claves[estadoDelAgente]));
}

/**
 * @param {'trabajando' | 'hecho' | 'fallo'} estado
 * @param {number} [hojas]
 * @returns {void}
 */
export function marcarAgente(estado, hojas = 0) {
  estadoDelAgente = estado;
  hojasDelAgente = hojas;
  for (const tarjeta of agentes) {
    pintarTarjeta(tarjeta);
  }
  for (const frase of frases) {
    pintarFrase(frase);
  }
}

export function olvidarAgentes() {
  agentes.clear();
  frases.clear();
  estadoDelAgente = 'trabajando';
  hojasDelAgente = 0;
}

function accionesDeLaHoja() {
  const leer = escribir(
    crear('a', { className: 'rc-boton-principal', href: '#paso-4' }),
    traducible('recorrido.carpeta.hoja-leer'),
  );
  leer.addEventListener('click', (evento) => {
    evento.preventDefault();
    irALaHoja();
  });
  const guardar = escribir(
    crear('button', { type: 'button', className: 'rc-boton-secundario' }),
    traducible('recorrido.documento.imprimir'),
  );
  guardar.addEventListener('click', () => imprimir('hoja'));
  return crear('div', { className: 'rc-doc-acciones' }, leer, guardar);
}

/**
 * @param {number} cursos
 * @param {boolean} lista
 * @returns {HTMLElement}
 */
export function crearTarjetaDeLaHoja(cursos, lista) {
  const icono = soloVisible(crear('span', { className: 'rc-doc-icono', textContent: 'A4' }));
  const hojas =
    cursos === 0
      ? traducible('recorrido.documento.hoja')
      : traducible('recorrido.documento.hojas', { numero: formatearNumero(2) });
  const contenido = ['formacion.carpeta.sin-cursos', 'recorrido.carpeta.hoja-un-curso'][cursos];
  const detalle = crear(
    'span',
    {},
    escribir(crear('span'), hojas),
    document.createTextNode(' · '),
    escribir(crear('span'), traducible(contenido ?? 'recorrido.carpeta.hoja-dos-cursos')),
  );
  const cabeza = crear(
    'div',
    { className: 'rc-doc-cabeza' },
    icono,
    crear('div', {}, escribir(crear('strong'), traducible('recorrido.carpeta.hoja-titulo')), detalle),
  );
  const tarjeta = crear('div', { className: 'rc-documento rc-documento-hoja' }, cabeza);
  if (lista) {
    tarjeta.append(accionesDeLaHoja());
  } else {
    tarjeta.append(
      escribir(crear('p', { className: 'rc-carpeta-pendiente' }), traducible('recorrido.carpeta.hoja-sin-documento')),
    );
  }
  return presentarDocumento(tarjeta, 'plan');
}

function guardarLosDos() {
  const boton = escribir(
    crear('button', { type: 'button', className: 'rc-boton-secundario rc-carpeta-los-dos' }),
    traducible('recorrido.carpeta.guardar-los-dos'),
  );
  boton.addEventListener('click', () => imprimir('los-dos'));
  return boton;
}

/**
 * @param {{ ocupacion: Parte | null, cursos: number | null, hojaLista?: boolean, alPrepararHoja: () => void }} contenido
 * @returns {HTMLElement}
 */
export function crearCarpeta({ ocupacion, cursos, hojaLista = false, alPrepararHoja }) {
  const informe = crearDocumentoDelInforme(ocupacion);
  const carpeta = crear(
    'div',
    { className: 'rc-carpeta' },
    escribir(crear('h3', { className: 'rc-carpeta-titulo' }), traducible('recorrido.carpeta.titulo')),
  );
  if (informe) {
    carpeta.append(presentarDocumento(informe, 'informe'));
  }
  if (cursos !== null) {
    carpeta.append(crearTarjetaDeLaHoja(cursos, hojaLista));
    if (informe && hojaLista) {
      carpeta.append(guardarLosDos());
    }
  } else {
    const preparar = escribir(
      crear('button', { type: 'button', className: 'rc-boton-secundario rc-carpeta-preparar' }),
      traducible('recorrido.hoja.preparar'),
    );
    preparar.addEventListener('click', alPrepararHoja);
    carpeta.append(preparar);
  }
  return carpeta;
}
