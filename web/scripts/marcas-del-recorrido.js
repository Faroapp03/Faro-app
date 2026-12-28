const MENSAJE_DE_LA_PERSONA = '#conversacion .rc-mensaje[data-autor="persona"]';

/** @returns {boolean} */
export function hayMensajeDeLaPersona() {
  return Boolean(document.querySelector(MENSAJE_DE_LA_PERSONA));
}
