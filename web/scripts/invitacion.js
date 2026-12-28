import { escucharBorrado } from './aviso-de-borrado.js';
import { crear } from './dom.js';
import { FORMATO } from './encuesta-codigo.js';
import { escribir, escribirAtributo } from './idioma.js';
import { seccionOculta } from './secciones.js';
import { conVersiones } from './textos.js';

const MARCA = '#invitacion=';
export const CLAVE_INVITACION = 'faro-invitacion';
const CLAVE_AVISO = 'faro-invitacion-aviso-encuesta';
const CLAVE_AVISO_ABIERTO = 'faro-aviso-encuesta-abierta';
const CANAL_INVITACION = 'faro-invitacion';
const PREFIJO_PARTICIPANTE = 'PART-';
const CLASE_DEL_ENLACE = 'pie-encuesta';
const TEXTO_DEL_ENLACE = conVersiones({ es: 'Encuesta del piloto', ca: 'Enquesta de la prova pilot' });
const NOMBRE_DEL_ENLACE = conVersiones({
  es: 'Encuesta del piloto (se abre en otra pestaña)',
  ca: 'Enquesta de la prova pilot (s’obre en una altra pestanya)',
});
const TEXTO_NO_DISPONIBLE = conVersiones({
  es: 'La encuesta no está disponible ahora. Tu invitación sigue guardada en esta pestaña.',
  ca: 'L’enquesta no està disponible ara. La teva invitació continua desada en aquesta pestanya.',
});
let escuchando = false;

/** @param {unknown} valor @returns {valor is string} */
function esInvitacion(valor) {
  return typeof valor === 'string' && FORMATO.test(valor) && valor.startsWith(PREFIJO_PARTICIPANTE);
}

/** @param {string} codigo @returns {string} */
export function enlaceDeLaEncuesta(codigo) {
  return `encuesta.html#codigo=${codigo}`;
}

/** @returns {string | null} */
export function invitacionGuardada() {
  try {
    const valor = sessionStorage.getItem(CLAVE_INVITACION);
    return esInvitacion(valor) ? valor : null;
  } catch {
    return null;
  }
}

/** @param {boolean} [abierta] */
export function marcarAvisoDeEncuesta(abierta = false) {
  const clave = abierta ? CLAVE_AVISO_ABIERTO : CLAVE_AVISO;
  try {
    if (sessionStorage.getItem(clave) !== null) {
      return false;
    }
    sessionStorage.setItem(clave, '1');
    return true;
  } catch {
    return false;
  }
}

export function cerrarAvisoDeEncuesta() {
  const aviso = /** @type {HTMLDialogElement | null} */ (document.querySelector('dialog.rc-encuesta-dialogo'));
  aviso?.close?.();
  aviso?.remove();
}

function retirarAccesos() {
  if (typeof document === 'undefined') {
    return;
  }
  for (const acceso of document.querySelectorAll(`.${CLASE_DEL_ENLACE}, .rc-entrega-encuesta`)) {
    acceso.remove();
  }
  cerrarAvisoDeEncuesta();
}

function borrarAqui() {
  try {
    sessionStorage.removeItem(CLAVE_INVITACION);
    sessionStorage.removeItem(CLAVE_AVISO);
  } catch {}
  retirarAccesos();
}

/** @param {unknown} usado */
function olvidarSiEs(usado) {
  if (usado === invitacionGuardada()) {
    borrarAqui();
  }
}

/**
 * @param {string} usado
 */
export function olvidarInvitacion(usado) {
  olvidarSiEs(usado);
  if (typeof BroadcastChannel === 'function') {
    const canal = new BroadcastChannel(CANAL_INVITACION);
    canal.postMessage(usado);
    canal.close();
  }
}

/** @param {string} valor */
function descodificado(valor) {
  try {
    return decodeURIComponent(valor);
  } catch {
    return null;
  }
}

/**
 * @returns {string | null}
 */
export function recogerInvitacion() {
  if (typeof location === 'undefined' || !location.hash.startsWith(MARCA)) {
    return null;
  }
  const codigo = descodificado(location.hash.slice(MARCA.length));
  if (codigo === null || !codigo.startsWith(PREFIJO_PARTICIPANTE)) {
    return null;
  }
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  if (!esInvitacion(codigo)) {
    return null;
  }
  try {
    if (invitacionGuardada() !== codigo) {
      sessionStorage.removeItem(CLAVE_AVISO);
      retirarAccesos();
    }
    sessionStorage.setItem(CLAVE_INVITACION, codigo);
  } catch {
    return null;
  }
  return codigo;
}

function mostrarAccesoALaEncuesta() {
  const codigo = invitacionGuardada();
  const pie = document.querySelector('footer nav');
  const yaEsta = pie?.querySelector(`.${CLASE_DEL_ENLACE}`);
  if (codigo === null || !pie || yaEsta || location.pathname.endsWith('/encuesta.html')) {
    return;
  }
  if (seccionOculta('encuesta')) {
    pie.append(escribir(crear('span', { className: CLASE_DEL_ENLACE }), TEXTO_NO_DISPONIBLE));
    return;
  }
  const enlace = crear('a', {
    className: CLASE_DEL_ENLACE,
    href: enlaceDeLaEncuesta(codigo),
    target: '_blank',
    rel: 'noopener',
  });
  escribirAtributo(enlace, 'aria-label', NOMBRE_DEL_ENLACE);
  pie.append(escribir(enlace, TEXTO_DEL_ENLACE));
}

export function iniciarInvitacion() {
  if (invitacionGuardada() === null) {
    return;
  }
  mostrarAccesoALaEncuesta();
  if (escuchando) {
    return;
  }
  escuchando = true;
  if (typeof BroadcastChannel === 'function') {
    new BroadcastChannel(CANAL_INVITACION).addEventListener('message', (evento) => olvidarSiEs(evento.data));
  }
  escucharBorrado(borrarAqui);
}

recogerInvitacion();
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    if (recogerInvitacion() !== null) {
      iniciarInvitacion();
    }
  });
}
