import { escribir } from '../../idioma.js';
import { traducible } from '../../textos.js';
import { ERRORES_DEL_MOTOR, ErrorFaro, problemaDe } from '../api/errores.js';
import { decirFaro } from '../conversacion.js';

/**
 * @param {unknown} error
 */
function textoDelFallo(error) {
  const relojAtrasado = error instanceof ErrorFaro && problemaDe(error.datos) === ERRORES_DEL_MOTOR.RELOJ_ATRASADO;
  return relojAtrasado ? error.explicacion : traducible('formacion.fallo');
}

/**
 * @param {unknown} error
 * @param {HTMLElement | null} aviso
 */
export function contarFalloDeFormacion(error, aviso) {
  if (aviso) {
    escribir(aviso, textoDelFallo(error));
  } else {
    decirFaro(textoDelFallo(error), { tipo: 'error' });
  }
}
