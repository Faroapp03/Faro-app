import { recogerInvitacion } from './invitacion.js';

let invitacion = retirarFragmento();
export function retirarFragmento() {
  return recogerInvitacion(location, history);
}
/** @returns {string|null} */
export function tomarInvitacion() {
  const valor = invitacion;
  invitacion = null;
  return valor;
}
