import { cifraHasta } from '../../cifras.js';
import { crear } from '../../dom.js';
import { evaluarHorarios } from './compatibilidad-horarios.js';
import { fechaOficial, fechaOficialEnFrase } from './textos-documento.js';

/** @import { PlanElegido } from './contrato.js' */
/** @import { OpcionPlan } from '../../../../src/seleccion-formacion/contrato.ts' */
/** @typedef {ReturnType<typeof evaluarHorarios>} Horarios */
const TEXTOS = {
  es: {
    conflicto: 'Hay que ajustar la agenda',
    iniciado:
      'Una convocatoria ya ha empezado. Su incorporación queda pendiente; el plan no da por hecho que puedas entrar a mitad del curso.',
  },
  ca: {
    conflicto: 'Cal ajustar l’agenda',
    iniciado:
      'Una convocatòria ja ha començat. La incorporació queda pendent; el pla no dona per fet que hi puguis entrar a mig curs.',
  },
};
/** @param {PlanElegido} plan @param {Horarios} horarios */
function coincidencia(plan, horarios) {
  const primero = horarios.conflictos[0];
  if (!primero) {
    return null;
  }
  const fecha = `${fechaOficial(primero.inicio, plan.idioma)} – ${fechaOficial(primero.fin, plan.idioma)}`;
  return plan.idioma === 'ca'
    ? `Les classes coincideixen (${fecha}). Consulta amb els proveïdors com pots seguir els cursos.`
    : `Las clases coinciden (${fecha}). Consulta con los proveedores cómo puedes seguir los cursos.`;
}
/** @param {PlanElegido} plan @param {Horarios} horarios */
function cargaPublicada(plan, horarios) {
  const mayor = [...horarios.semanasLectivas].sort((a, b) => b.horas - a.horas)[0];
  if (!mayor) {
    return null;
  }
  const horas = cifraHasta(mayor.horas, 1);
  const semana = fechaOficialEnFrase(mayor.inicio, plan.idioma, 'de');
  return plan.idioma === 'ca'
    ? `La setmana amb més sessions publicades, la ${semana}, suma ${horas} h de classe. El temps de pràctica va a part.`
    : `La semana con más sesiones publicadas, la ${semana}, suma ${horas} h de clase. El tiempo de práctica va aparte.`;
}
/** @param {PlanElegido} plan */
function avisoDeHorarios(plan) {
  const horarios = evaluarHorarios(plan);
  const cruce = coincidencia(plan, horarios);
  if (!cruce) {
    return null;
  }
  const t = TEXTOS[plan.idioma];
  const textos = [cruce];
  const carga = cargaPublicada(plan, horarios);
  if (carga) {
    textos.push(carga);
  }
  if (horarios.incorporacionPendiente.length) {
    textos.push(t.iniciado);
  }
  const nodo = crear(
    'section',
    { className: 'rc-plan-horarios', role: 'status' },
    crear('h4', { textContent: t.conflicto }),
    ...textos.map((texto) => crear('p', { textContent: texto })),
  );
  nodo.dataset.estado = horarios.estado;
  return nodo;
}

/**
 * @param {import('../../../../src/seleccion-formacion/contrato.ts').SeleccionFormacion} seleccion
 * @param {(ia:OpcionPlan,digital:OpcionPlan)=>PlanElegido} formar
 */
export function avisoParaEleccion(seleccion, formar) {
  return (/** @type {string} */ ia, /** @type {string} */ digital) => {
    const primera = seleccion.opciones.ia.find((o) => o.oferta.unidad.id === ia);
    const segunda = seleccion.opciones.digital.find((o) => o.oferta.unidad.id === digital);
    if (!primera || !segunda) {
      throw new TypeError('La selección de cursos ha cambiado');
    }
    return avisoDeHorarios(formar(primera, segunda));
  };
}
