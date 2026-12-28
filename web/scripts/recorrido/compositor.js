import { porId } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { MAX_RELATO as MAX_LETRAS_MENSAJE } from '../protocolo-web.js';
import { traducible } from '../textos.js';
import { EVENTO_PENSANDO, faroEstaPensando } from './conversacion.js';
import { formatearNumero } from './formato.js';
import { anunciar, enfocar, hayPeticionEnCurso } from './pagina.js';

/** @import { Parte } from '../textos.js' */

export { MAX_RELATO as MAX_LETRAS_MENSAJE } from '../protocolo-web.js';

const MINIMO_QUE_CABE = 1;
const AVISAR_DESDE = 0.9;
const LINEAS_MAXIMAS = 6;
const LINEAS_MAXIMAS_AMPLIADO = 14;
// @ts-expect-error `userAgentData` (User-Agent Client Hints) aún no está en los tipos del DOM; donde falta, `platform`.
const TECLA_DE_ENVIO_AMPLIADO = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform ?? navigator.platform)
  ? '⌘'
  : 'Ctrl';

/**
 * @typedef {{ etiqueta: Parte, marcador: Parte, limite?: number, compacto?: boolean, volver?: number,
 *   alEnviar: (texto: string) => void }} ConfiguracionDeLaBarra
 */

/**
 * @type {(texto: string) => void}
 */
let alEnviarEnEsteModo = () => {};

function campo() {
  return porId('mensaje', HTMLTextAreaElement);
}
function estaAmpliado() {
  return porId('compositor').dataset.ampliado === 'true';
}

/**
 * @param {number} limite
 * @returns {boolean}
 */
function barraLlena(limite) {
  return limite < MINIMO_QUE_CABE;
}

function estaLlena() {
  return porId('compositor').dataset.lleno === 'true';
}

function ajustarAltura() {
  const elemento = campo();
  if (!elemento.value) {
    elemento.style.height = '';
    elemento.classList.remove('rc-desborda');
    return;
  }
  const estilo = getComputedStyle(elemento);
  const relleno = Number.parseFloat(estilo.paddingTop) + Number.parseFloat(estilo.paddingBottom);
  const lineas = estaAmpliado() ? LINEAS_MAXIMAS_AMPLIADO : LINEAS_MAXIMAS;
  const maxima = Number.parseFloat(estilo.lineHeight) * lineas + relleno;
  elemento.style.height = 'auto';
  elemento.style.height = `${Math.min(elemento.scrollHeight, maxima)}px`;
  elemento.classList.toggle('rc-desborda', elemento.scrollHeight > maxima);
}

function actualizarContador() {
  const limite = campo().maxLength;
  const escritas = campo().value.length;
  /** @type {Parte} */
  let aviso = '';
  if (estaLlena()) {
    aviso = traducible('recorrido.compositor.maximo', { maximo: formatearNumero(MAX_LETRAS_MENSAJE) });
  } else if (escritas >= limite * AVISAR_DESDE) {
    aviso = traducible('recorrido.compositor.contador', {
      escritas: formatearNumero(escritas),
      limite: formatearNumero(limite),
    });
  }
  escribir(porId('contador-mensaje'), aviso);
}

function alEscribir() {
  ajustarAltura();
  actualizarContador();
}

/**
 * @param {MouseEvent} evento
 */
function conservarFocoAlPulsar(evento) {
  if (
    evento.button === 0 &&
    document.activeElement === campo() &&
    evento.target instanceof Element &&
    evento.target.closest('#compositor button, .rc-nueva-corta') &&
    matchMedia('(max-width: 760px) and (pointer: coarse)').matches
  ) {
    evento.preventDefault();
  }
}

/**
 * @param {SubmitEvent} evento
 */
function enviar(evento) {
  evento.preventDefault();
  if (estaLlena()) {
    return;
  }
  const texto = campo().value.trim();
  if (!texto) {
    enfocarCompositor();
    return;
  }
  if (hayPeticionEnCurso()) {
    return;
  }
  if (faroEstaPensando()) {
    anunciar(traducible('recorrido.pensamiento.barra'));
    return;
  }
  campo().value = '';
  alEscribir();
  alEnviarEnEsteModo(texto);
}

/** @returns {Parte} */
function teclasDeEnvio() {
  return estaAmpliado()
    ? traducible('recorrido.compositor.enter-ampliado', { tecla: TECLA_DE_ENVIO_AMPLIADO })
    : traducible('recorrido.compositor.enter');
}

function aplicarPensando() {
  const pensando = faroEstaPensando();
  const formulario = porId('compositor');
  if (pensando === (formulario.dataset.pensando === 'true')) {
    return;
  }
  formulario.dataset.pensando = String(pensando);
  /** @type {HTMLButtonElement | null} */
  const boton = formulario.querySelector('.rc-enviar');
  if (boton) {
    const nombre = pensando ? 'recorrido.pensamiento.barra' : 'recorrido.compositor.enviar';
    escribirAtributo(boton, 'aria-label', traducible(nombre));
    if (pensando) {
      boton.setAttribute('aria-disabled', 'true');
    } else {
      boton.removeAttribute('aria-disabled');
    }
  }
  escribir(porId('rc-teclas'), pensando ? traducible('recorrido.pensamiento.barra') : teclasDeEnvio());
}

/**
 * @param {boolean} activo
 */
function ampliar(activo) {
  porId('compositor').dataset.ampliado = String(activo);
  escribir(
    porId('ampliar-texto'),
    traducible(activo ? 'recorrido.compositor.reducir' : 'recorrido.compositor.ampliar'),
  );
  if (!faroEstaPensando()) {
    escribir(porId('rc-teclas'), teclasDeEnvio());
  }
  campo().enterKeyHint = activo ? 'enter' : 'send';
  ajustarAltura();
}

/**
 * @param {HTMLFormElement} formulario
 */
function enviarFormulario(formulario) {
  if (typeof formulario.requestSubmit === 'function') {
    formulario.requestSubmit();
  } else {
    formulario.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }
}

/**
 * @param {KeyboardEvent} evento
 */
function alPulsarTecla(evento) {
  if (evento.key === 'Escape' && estaAmpliado()) {
    evento.preventDefault();
    ampliar(false);
    return;
  }
  if (evento.key !== 'Enter' || evento.shiftKey || evento.isComposing) {
    return;
  }
  if (estaAmpliado() && !evento.ctrlKey && !evento.metaKey) {
    return;
  }
  evento.preventDefault();
  enviarFormulario(porId('compositor', HTMLFormElement));
}

/**
 * @param {boolean} abrir
 * @param {{ devolverFoco?: boolean }} [opciones]
 */
function alternarPrivacidad(abrir, { devolverFoco = true } = {}) {
  const aviso = porId('aviso-privacidad');
  const boton = porId('abrir-privacidad');
  aviso.hidden = !abrir;
  boton.setAttribute('aria-expanded', String(abrir));
  if (abrir) {
    enfocar(porId('t-privacidad'));
  } else if (devolverFoco) {
    boton.focus({ preventScroll: true });
  }
}

/**
 * @param {MouseEvent} evento
 */
function cerrarPrivacidadAlPulsarFuera(evento) {
  const aviso = porId('aviso-privacidad');
  const destino = evento.target;
  if (
    !(destino instanceof Node) ||
    aviso.hidden ||
    aviso.contains(destino) ||
    porId('abrir-privacidad').contains(destino)
  ) {
    return;
  }
  alternarPrivacidad(false, { devolverFoco: false });
}

/**
 * @param {ConfiguracionDeLaBarra} configuracion
 */
export function cambiarModo({ etiqueta, marcador, limite = MAX_LETRAS_MENSAJE, compacto = true, volver, alEnviar }) {
  alEnviarEnEsteModo = alEnviar;
  const formulario = porId('compositor');
  formulario.dataset.compacto = String(compacto);
  const botonVolver = porId('volver-compositor');
  botonVolver.hidden = volver === undefined;
  if (volver !== undefined) {
    botonVolver.dataset.volver = String(volver);
  } else {
    delete botonVolver.dataset.volver;
  }
  escribir(porId('etiqueta-mensaje'), etiqueta);
  escribirAtributo(campo(), 'placeholder', marcador);
  const llena = barraLlena(limite);
  formulario.dataset.lleno = String(llena);
  campo().readOnly = llena;
  campo().maxLength = llena ? MAX_LETRAS_MENSAJE : limite;
  if (!llena) {
    campo().value = prefijoDelCampo(campo().value, limite);
  }
  if (compacto && estaAmpliado()) {
    ampliar(false);
  }
  alEscribir();
}

/**
 * @param {string} texto
 * @param {number} limite
 * @returns {string}
 */
function prefijoDelCampo(texto, limite) {
  const partido = /[\uD800-\uDBFF]/.test(texto.charAt(limite - 1)) && /[\uDC00-\uDFFF]/.test(texto.charAt(limite));
  return texto.slice(0, partido ? limite - 1 : limite);
}

/**
 * @param {string} texto
 */
function fijarTexto(texto) {
  campo().value = prefijoDelCampo(texto, campo().maxLength);
  alEscribir();
}

/**
 * @param {string} texto
 */
export function ponerTexto(texto) {
  const escrito = campo().value.trim();
  if (!escrito) {
    fijarTexto(texto);
    return;
  }
  const juntos = `${texto} ${escrito}`;
  if (juntos.length <= campo().maxLength) {
    fijarTexto(juntos);
  }
}

/**
 * @returns {string}
 */
export function textoEnLaBarra() {
  return campo().value;
}

export function vaciarBarra() {
  if (estaAmpliado()) {
    ampliar(false);
  }
  fijarTexto('');
}

/**
 * @param {string} texto
 */
export function anadirAlBorrador(texto) {
  if (estaLlena()) {
    return;
  }
  const escrito = campo().value.trimEnd();
  fijarTexto(escrito ? `${escrito} ${texto}` : texto);
  const final = campo().value.length;
  campo().focus({ preventScroll: true });
  campo().setSelectionRange(final, final);
}

export function enfocarCompositor() {
  mostrarCompositor(true);
  campo().focus({ preventScroll: true });
}

/**
 * @param {boolean} visible
 */
export function mostrarCompositor(visible) {
  porId('compositor').hidden = !visible;
}

export function iniciarCompositor() {
  const formulario = porId('compositor');
  formulario.hidden = false;
  formulario.addEventListener('submit', enviar);
  document.addEventListener('mousedown', conservarFocoAlPulsar);
  document.addEventListener(EVENTO_PENSANDO, aplicarPensando);
  campo().addEventListener('input', alEscribir);
  campo().addEventListener('keydown', alPulsarTecla);
  porId('abrir-privacidad').addEventListener('click', () =>
    alternarPrivacidad(porId('aviso-privacidad').hidden === true),
  );
  porId('cerrar-privacidad').addEventListener('click', () => alternarPrivacidad(false));
  porId('aviso-privacidad').addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') {
      alternarPrivacidad(false);
    }
  });
  document.addEventListener('click', cerrarPrivacidadAlPulsarFuera);
  porId('ampliar').addEventListener('click', () => {
    ampliar(!estaAmpliado());
    campo().focus({ preventScroll: true });
  });
  alEscribir();
}
