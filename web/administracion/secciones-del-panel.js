import { SECCIONES_WEB } from '../scripts/secciones-contrato.js';

export const SECCIONES_DEL_APARTADO = Object.freeze(
  SECCIONES_WEB.filter(({ id, rutas }) => rutas.length > 0 && id !== 'encuesta'),
);
