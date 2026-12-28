import { fechaIso, horaEscrita, partesEnZona } from '../../fechas.js';
import { conocido, duracionPublicada, modalidad } from './ficha-oferta.js';
import { esAsincronaEnPlan } from './sincronia-proveedor.js';

/** @import { CampoHecho, PeriodoCalendario } from '../../../../src/catalogo-cursos/contrato.ts' */
/** @import { OpcionPlan, PlanElegido } from './contrato.js' */
/** @param {OpcionPlan} opcion @param {CampoHecho} campo */
function calendario(opcion, campo) {
  const valor = conocido(opcion.oferta.hechos[campo]);
  return valor && typeof valor === 'object' && 'tipo' in valor ? valor : null;
}

/** @param {string|null} fecha @returns {boolean} */
export function horaConZonaValida(fecha) {
  return Boolean(
    fecha &&
      !fecha.endsWith('-00:00') &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(fecha) &&
      Number.isFinite(Date.parse(fecha)),
  );
}

/** @param {string} fecha */
export function diaPublicado(fecha) {
  return horaConZonaValida(fecha) ? fechaIso(partesEnZona(fecha)) : fecha.slice(0, 10);
}

/** @param {OpcionPlan} opcion */
function materialARitmoPropio(opcion) {
  return (
    opcion.oferta.proveedor_id === 'cibervoluntarios' &&
    opcion.oferta.tipo_unidad === 'material_autoformacion' &&
    conocido(opcion.oferta.hechos.sincronia) === null &&
    /^https:\/\/(?:www\.)?cibervoluntarios\.org\/es\/formacion-gratuita\/aprende-a-tu-ritmo\//.test(opcion.oferta.url)
  );
}

/** @param {PeriodoCalendario} sesion */
export function horasDeClase({ inicio, fin }) {
  if (!inicio || !horaConZonaValida(inicio)) {
    return null;
  }
  const hora = horaEscrita(partesEnZona(inicio));
  return fin && horaConZonaValida(fin) && diaPublicado(fin) === diaPublicado(inicio)
    ? `${hora}–${horaEscrita(partesEnZona(fin))}`
    : hora;
}

/** @param {OpcionPlan} opcion @param {CampoHecho} campo @param {'matricula'|'ventana-acceso'} tipo */
function ventanaPublicada(opcion, campo, tipo) {
  const periodo = calendario(opcion, campo);
  return periodo?.tipo === tipo ? periodo : null;
}

/** @param {OpcionPlan} opcion @param {number} indice @param {PlanElegido['idioma']} idioma */
function cursoConFechas(opcion, indice, idioma) {
  const formacion = calendario(opcion, 'calendario_formacion');
  const sesiones =
    formacion?.tipo === 'sesiones'
      ? [...formacion.sesiones].sort((a, b) => (a.inicio ?? '\uffff').localeCompare(b.inicio ?? '\uffff'))
      : [];
  const periodo = formacion?.tipo === 'periodo-formativo' ? formacion : null;
  const comienzo = sesiones[0]?.inicio ?? periodo?.inicio ?? null;
  const horas = conocido(opcion.oferta.hechos.horas_publicadas);
  return {
    opcion,
    indice,
    sesiones,
    periodo,
    comienzo,
    dia: comienzo ? diaPublicado(comienzo) : null,
    aula: ventanaPublicada(opcion, 'calendario_aula', 'ventana-acceso'),
    matricula: ventanaPublicada(opcion, 'calendario_matricula', 'matricula'),
    aTuRitmo: formacion?.tipo !== 'sesiones' && (esAsincronaEnPlan(opcion) || materialARitmoPropio(opcion)),
    modalidad: modalidad(opcion, idioma),
    duracion: duracionPublicada(typeof horas === 'number' ? horas : null, idioma),
    gratuito: conocido(opcion.oferta.hechos.coste_formacion_tipo) === 'gratis_formacion',
  };
}

/** @param {PlanElegido} plan */
export function cursosDelDocumento(plan) {
  return plan.elecciones
    .map((opcion, indice) => cursoConFechas(opcion, indice, plan.idioma))
    .sort((a, b) => (a.dia ?? '\uffff').localeCompare(b.dia ?? '\uffff'))
    .map((curso, orden) => ({ ...curso, letra: orden === 0 ? 'A' : 'B' }));
}

/** @typedef {ReturnType<typeof cursosDelDocumento>[number]} CursoDocumento */
