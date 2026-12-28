import {
  conArticulo,
  fechaCorta,
  fechaCortaConHora,
  partesDelDia,
  partesEnZona,
  partesUtc,
  ZONA_BARCELONA,
} from '../../fechas.js';

const ES = {
  acreditacion: 'Acredita tus competencias',
  acreditacionNivel: 'Nivel',
  acreditacionDescripcion: 'Reconoce oficialmente lo que has aprendido trabajando.',
  acreditacionTramite: 'Acreditació de competències professionals',
  acreditacionEtiquetaTramite: 'Trámite',
  acreditacionEtiquetaSolicitud: 'Solicitud',
  acreditacionEtiquetaOrientacion: 'Orientación',
  acreditacionSolicitud: 'En la ficha oficial elige «Sol·licitar la inscripció».',
  acreditacionOrientacionBuscar: 'Busca',
  acreditacionPunto: 'un punto de orientación',
  acreditacionIndicar: 'Indica',
  acreditacionGrupo: 'Relacionado con tu grupo de ocupaciones',
  acreditacionTramiteGeneralitat: 'Trámite de la Generalitat',
  acreditacionAbrirTramite: 'Abrir el trámite',
  acreditacionNorma: 'Norma del certificado',
  objetivo: 'Tu objetivo',
  nivel: 'Nivel en IA',
  nivelDigital: 'Nivel digital',
  inicial: 'Inicial',
  intermedio: 'Intermedio',
  avanzado: 'Avanzado',
  idiomas: 'Idiomas',
  modalidad: 'Modalidad',
  cualquiera: 'Sin preferencia',
  'en-linea': 'En línea',
  presencial: 'Presencial',
  inicio: 'Inicio propuesto',
  noConsta: 'No consta',
  certificadoGeneral: 'Gratuito según condiciones generales del proveedor',
  certificadoFicha: 'Gratuito según la ficha publicada',
  certificadoMaterial: 'Gratuito según el material observado',
  condicionesGenerales: 'según condiciones generales del proveedor',
  materialObservado: 'según el material observado',
  comprobado: 'Comprobado',
  alcance: 'Elegir un curso no garantiza la admisión ni el certificado. Inscríbete con el proveedor.',
  hoja: 'Hoja',
  de: 'de',
};
const CA = {
  acreditacion: 'Acredita les teves competències',
  acreditacionNivel: 'Nivell',
  acreditacionDescripcion: 'Reconeix oficialment el que has après treballant.',
  acreditacionTramite: 'Acreditació de competències professionals',
  acreditacionEtiquetaTramite: 'Tràmit',
  acreditacionEtiquetaSolicitud: 'Sol·licitud',
  acreditacionEtiquetaOrientacion: 'Orientació',
  acreditacionSolicitud: 'A la fitxa oficial tria «Sol·licitar la inscripció».',
  acreditacionOrientacionBuscar: 'Busca',
  acreditacionPunto: 'un punt d’orientació',
  acreditacionIndicar: 'Indica',
  acreditacionGrupo: 'Relacionat amb el teu grup d’ocupacions',
  acreditacionTramiteGeneralitat: 'Tràmit de la Generalitat',
  acreditacionAbrirTramite: 'Obre el tràmit',
  acreditacionNorma: 'Norma del certificat',
  objetivo: 'El teu objectiu',
  nivel: 'Nivell en IA',
  nivelDigital: 'Nivell digital',
  inicial: 'Inicial',
  intermedio: 'Intermedi',
  avanzado: 'Avançat',
  idiomas: 'Idiomes',
  modalidad: 'Modalitat',
  cualquiera: 'Sense preferència',
  'en-linea': 'En línia',
  presencial: 'Presencial',
  inicio: 'Inici proposat',
  noConsta: 'No consta',
  certificadoGeneral: 'Gratuït segons les condicions generals del proveïdor',
  certificadoFicha: 'Gratuït segons la fitxa publicada',
  certificadoMaterial: 'Gratuït segons el material observat',
  condicionesGenerales: 'segons les condicions generals del proveïdor',
  materialObservado: 'segons el material observat',
  comprobado: 'Comprovat',
  alcance: 'Triar un curs no garanteix l’admissió ni el certificat. Inscriu-te amb el proveïdor.',
  hoja: 'Full',
  de: 'de',
};
/** @param {'es'|'ca'} idioma @param {keyof typeof ES} clave */
export function textoDocumento(idioma, clave) {
  return (idioma === 'ca' ? CA : ES)[clave];
}
/** @param {string} fecha @param {'es'|'ca'} idioma */
export function fechaDelPlan(fecha, idioma) {
  return fechaCorta(fecha.length === 10 ? partesDelDia(fecha) : partesUtc(fecha), idioma);
}

/**
 * @param {string} instante
 * @param {'es'|'ca'} idioma
 * @param {{conHora?: boolean}} [opciones]
 */
export function fechaEnBarcelona(instante, idioma, { conHora = false } = {}) {
  const partes = partesEnZona(instante, ZONA_BARCELONA);
  return conHora ? fechaCortaConHora(partes, idioma) : fechaCorta(partes, idioma);
}

const HORA_OFICIAL = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/u;
const HUSO_DESCONOCIDO = '-00:00';

/**
 * @param {string} fecha
 * @param {'es'|'ca'} idioma
 */
export function fechaOficial(fecha, idioma) {
  const hora = HORA_OFICIAL.exec(fecha);
  if (!hora) {
    return fechaDelPlan(fecha.slice(0, 10), idioma);
  }
  if (hora[2] === HUSO_DESCONOCIDO) {
    const dia = fechaDelPlan(fecha.slice(0, 10), idioma);
    return `${dia}, ${hora[1]} (${idioma === 'ca' ? 'fus horari per confirmar' : 'huso horario por confirmar'})`;
  }
  return fechaEnBarcelona(fecha, idioma, { conHora: true });
}

/** @param {string} fecha */
function diaDeLaFechaOficial(fecha) {
  const huso = HORA_OFICIAL.exec(fecha)?.[2];
  return huso && huso !== HUSO_DESCONOCIDO
    ? partesEnZona(fecha, ZONA_BARCELONA).dia
    : partesDelDia(fecha.slice(0, 10)).dia;
}

/**
 * @param {string} fecha
 * @param {'es'|'ca'} idioma
 * @param {'el'|'al'|'hasta'|'desde'|'de'} forma
 */
export function fechaOficialEnFrase(fecha, idioma, forma) {
  return conArticulo(fechaOficial(fecha, idioma), diaDeLaFechaOficial(fecha), idioma, forma);
}
