import { TEXTOS_FORMACION as CA } from '../../../idiomas/ca/formacion.js';
import { TEXTOS_FORMACION as ES } from '../../../idiomas/es/formacion.js';
import { crear } from '../../dom.js';
import { fechaLarga, partesEnZona } from '../../fechas.js';
import { bloqueDeAcreditacion } from './acreditacion-documento.js';
import { calendarioDelDocumento, insignia } from './calendario-documento.js';
import { botonDelCalendario } from './calendario-ics.js';
import { evaluarHorarios } from './compatibilidad-horarios.js';
import { cursosDelDocumento } from './datos-documento.js';
import { tituloDelCurso } from './ficha-oferta.js';
import { contactosDelDocumento, pasoParaEmpezar } from './fichas-documento.js';
import { bloqueMientrasTanto } from './mientras-tanto.js';
import { ROTULOS_HOJA } from './rotulos-hoja.js';
import { fechaOficial } from './textos-documento.js';

/** @import { PlanElegido, IdiomaPlan } from './contrato.js' */
/** @import { CursoDocumento } from './datos-documento.js' */

/** @param {PlanElegido} plan @param {number} numero @param {number} total @param {Node[]} bloques */
function hoja(plan, numero, total, bloques) {
  const t = ROTULOS_HOJA[plan.idioma];
  const pagina = crear(
    'section',
    { className: 'hd-hoja' },
    crear(
      'div',
      { className: 'hd-banda' },
      crear('span', { className: 'pe-logo', textContent: 'FARO' }),
      crear('span', { textContent: fechaLarga(partesEnZona(plan.confirmadoEl), plan.idioma) }),
    ),
    crear('div', { className: 'hd-cuerpo' }, ...bloques),
    crear('footer', { className: 'hd-pie' }, t.pie, crear('span', { textContent: `${numero} / ${total}` })),
  );
  pagina.dataset.hoja = String(numero);
  pagina.setAttribute('aria-labelledby', numero === 1 ? 'hd-titulo' : 'hd-titulo-2');
  return pagina;
}

/** @param {number} numero @param {string} unidad @param {string} texto */
function cifra(numero, unidad, texto) {
  return crear(
    'div',
    {},
    crear('p', { className: 'pe-cifra' }, String(numero), crear('span', { textContent: unidad })),
    crear('p', { className: 'pe-nota', textContent: texto }),
  );
}

/** @param {CursoDocumento[]} cursos @param {IdiomaPlan} idioma */
function resumen(cursos, idioma) {
  const t = ROTULOS_HOJA[idioma];
  const clases = cursos.reduce((total, curso) => total + curso.sesiones.length, 0);
  const flexibles = cursos.filter((curso) => curso.aTuRitmo).length;
  const primeraClase = cursos.find((curso) => curso.sesiones.length && curso.comienzo)?.comienzo;
  const fechaDeClase = primeraClase ? `${t.primeraClase} · ${fechaOficial(primeraClase, idioma)}` : t.publicadas;
  return crear(
    'div',
    { className: 'pe-resumen' },
    cifra(
      cursos.length,
      cursos.length === 1 ? t.curso : t.cursosPlural,
      cursos.every((c) => c.gratuito) ? t.gratis : t.elegidos,
    ),
    ...(clases > 0 ? [cifra(clases, clases === 1 ? t.clase : t.clases, fechaDeClase)] : []),
    ...(flexibles > 0 ? [cifra(flexibles, t.ritmo.toLocaleLowerCase(idioma), t.flexible)] : []),
  );
}

/** @param {CursoDocumento} curso @param {IdiomaPlan} idioma */
function filaDeCurso(curso, idioma) {
  const t = ROTULOS_HOJA[idioma];
  const { opcion, letra, sesiones } = curso;
  const datos = [
    curso.modalidad,
    sesiones.length > 0 && `${sesiones.length} ${sesiones.length === 1 ? t.clase : t.clases}`,
    curso.aTuRitmo && t.ritmo.toLocaleLowerCase(idioma),
    curso.duracion,
  ]
    .filter(Boolean)
    .join(' · ');
  return crear(
    'li',
    {},
    insignia(letra),
    crear(
      'div',
      {},
      crear('strong', {}, tituloDelCurso(opcion)),
      crear('p', { className: 'pe-nota', textContent: `${opcion.proveedor} · ${t[opcion.bloque]}` }),
    ),
    crear('span', { className: 'pe-curso-formato', textContent: datos }),
  );
}

/** @param {PlanElegido} plan */
function mientrasTanto(plan) {
  const d = plan.idioma === 'ca' ? CA : ES;
  return bloqueMientrasTanto(
    (elemento, clave) => {
      elemento.textContent = d[/** @type {keyof typeof d} */ (clave)];
      return elemento;
    },
    { conAcreditacion: Boolean(plan.acreditacion), clase: 'pe-mientras-tanto' },
  );
}

/** @param {PlanElegido} plan @param {CursoDocumento[]} cursos */
function primeraHoja(plan, cursos) {
  const t = ROTULOS_HOJA[plan.idioma];
  const bloques = [
    crear(
      'header',
      { className: 'pe-cabecera' },
      crear('h2', { id: 'hd-titulo', textContent: t.titulo }),
      ...(plan.perfil ? [crear('p', {}, t.perfil, crear('strong', { textContent: plan.perfil }))] : []),
    ),
  ];
  if (!cursos.length) {
    bloques.push(crear('p', { textContent: t.sinCursos }), mientrasTanto(plan));
    return hoja(plan, 1, 1, [...bloques, ...bloqueDeAcreditacion(plan)]);
  }
  const sesiones = cursos.flatMap(({ sesiones, indice, opcion }) =>
    sesiones.map((sesion) => ({ ...sesion, indice, bloque: opcion.bloque })),
  );
  const calendario = botonDelCalendario(plan, { sesiones, semanas: [] });
  const aviso = evaluarHorarios(plan).conflictos.length
    ? [crear('p', { className: 'pe-aviso', textContent: t.conflicto })]
    : [];
  return hoja(plan, 1, 2, [
    ...bloques,
    resumen(cursos, plan.idioma),
    crear(
      'section',
      { className: 'pe-tus-cursos' },
      crear('h3', { textContent: t.cursos }),
      crear('ul', { className: 'pe-lista-cursos' }, ...cursos.map((curso) => filaDeCurso(curso, plan.idioma))),
    ),
    calendarioDelDocumento(plan, cursos),
    ...aviso,
    ...calendario,
  ]);
}

/** @param {PlanElegido} plan @param {CursoDocumento[]} cursos */
function segundaHoja(plan, cursos) {
  const t = ROTULOS_HOJA[plan.idioma];
  return hoja(plan, 2, 2, [
    crear(
      'header',
      { className: 'pe-cabecera' },
      crear('h2', { id: 'hd-titulo-2', textContent: t.siguiente }),
      crear('p', {
        textContent: cursos.length > 1 && cursos.some((c) => c.dia) ? `${t.acceso} ${t.primero}` : t.acceso,
      }),
    ),
    crear('ol', { className: 'pe-pasos' }, ...cursos.map((curso) => pasoParaEmpezar(curso, plan.idioma))),
    contactosDelDocumento(cursos, plan.idioma),
    ...bloqueDeAcreditacion(plan),
  ]);
}

/** @param {PlanElegido} plan */
export function crearDocumentoDelPlan(plan) {
  const cursos = cursosDelDocumento(plan);
  const hojas = [primeraHoja(plan, cursos)];
  if (cursos.length) {
    hojas.push(segundaHoja(plan, cursos));
  }
  const documento = crear(
    'div',
    { className: 'hd', lang: plan.idioma },
    crear('div', { className: 'hd-documento' }, ...hojas),
  );
  documento.dataset.planElegido = '';
  return documento;
}
