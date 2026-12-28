import { MAX_RELATO, MAX_TAREAS } from './limites.ts';

export interface Aviso {
  tipo: 'datos-personales' | 'fuera-de-tema' | 'ayuda' | 'recorte' | 'busqueda-por-palabras';
  texto: string;
}

export function conPuntosDeMiles(entero: number): string {
  if (!Number.isSafeInteger(entero)) {
    throw new RangeError('El aviso solo escribe enteros');
  }
  return String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export const AVISO_DATOS =
  'Faro ha quitado del texto procesado los datos personales que ha reconocido. Evita incluir datos personales.';
export const AVISO_FUERA_DE_TEMA = 'Solo puedo ayudarte con la descripción de tu trabajo. Cuéntame qué tareas haces.';
export const AVISO_DATOS_CA =
  'Faro ha tret del text processat les dades personals que ha reconegut. Evita incloure dades personals.';
export const AVISO_FUERA_DE_TEMA_CA =
  'Només et puc ajudar amb la descripció de la teva feina. Explica’m quines tasques fas.';
export const AVISO_AYUDA =
  'Si estás pasando por un momento difícil, llama al 024, la línea de atención a la conducta suicida: es gratuita, confidencial y está disponible las 24 horas del día, los 365 días del año. En caso de emergencia vital inminente, llama al 112.';
export const AVISO_AYUDA_CA =
  "Si estàs passant per un moment difícil, truca al 024, el telèfon d'atenció a la conducta suïcida: és gratuït, confidencial i està disponible les 24 hores del dia, els 365 dies de l'any. En cas d'emergència vital imminent, truca al 112.";
export const AVISO_BUSQUEDA_POR_PALABRAS =
  'Faro busca por palabras las ocupaciones que encajan con lo que cuentas, y tú eliges la tuya.';
export const AVISO_BUSQUEDA_POR_PALABRAS_CA =
  'Faro cerca per paraules les ocupacions que encaixen amb el que expliques, i tu tries la teva.';
export const PREGUNTA_ESTANDAR = '¿Qué tareas haces normalmente en tu trabajo?';

export const AVISO_RELATO_LARGO =
  `Tu relato es muy largo: Faro ha leído los primeros ${conPuntosDeMiles(MAX_RELATO)} caracteres. ` +
  'Si falta alguna tarea, podrás añadirla en el siguiente paso.';
export const AVISO_MAX_TAREAS =
  `Faro recoge como máximo ${MAX_TAREAS} tareas de cada relato. ` +
  'Si falta alguna, podrás añadirla en el siguiente paso.';
