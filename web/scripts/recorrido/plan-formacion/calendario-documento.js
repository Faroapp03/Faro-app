import { crear } from '../../dom.js';
import {
  alMesCatalan,
  fechaCompleta,
  fechaIso,
  mesYAnio,
  mesYAnioEnFrase,
  nombreDelDia,
  partesDelDia,
  partesEnZona,
} from '../../fechas.js';
import { lista } from '../../lista.js';
import { diasDelMes } from '../formacion/fechas-selector.js';
import { diaPublicado, horasDeClase } from './datos-documento.js';
import { ROTULOS_HOJA } from './rotulos-hoja.js';

/** @import { IdiomaPlan, PlanElegido } from './contrato.js' */
/** @import { CursoDocumento } from './datos-documento.js' */
const DIAS_SEMANA = 7;
const ANIO_MES = 'AAAA-MM'.length;

/** @param {string} letra */
export function insignia(letra) {
  return crear('span', { className: `pe-letra pe-curso-${letra}`, textContent: letra });
}

/** @param {CursoDocumento} curso @param {IdiomaPlan} idioma */
function fechasDelCurso(curso, idioma) {
  const t = ROTULOS_HOJA[idioma];
  if (curso.sesiones.length > 0) {
    return curso.sesiones.flatMap((sesion, indice) =>
      sesion.inicio
        ? [
            {
              letra: curso.letra,
              dia: diaPublicado(sesion.inicio),
              etiqueta: `${t.clase} ${indice + 1}/${curso.sesiones.length}`,
              hora: horasDeClase(sesion) ?? t.horaPendiente,
            },
          ]
        : [],
    );
  }
  return curso.dia ? [{ letra: curso.letra, dia: curso.dia, etiqueta: t.inicio, hora: '' }] : [];
}

/**
 * @param {CursoDocumento} curso
 * @param {string} hoy
 */
function disponibleHoy(curso, hoy) {
  const { oferta } = curso.opcion;
  const ventanas = [curso.aula, curso.periodo, curso.matricula, oferta.preinscripcion];
  const futuro = ventanas.some((ventana) => ventana?.inicio && diaPublicado(ventana.inicio) > hoy);
  const pasado = ventanas.some((ventana) => ventana?.fin && diaPublicado(ventana.fin) < hoy);
  return !futuro && !pasado && (!oferta.cierra_el || diaPublicado(oferta.cierra_el) >= hoy);
}

/** @param {CursoDocumento} curso */
function conPlazo(curso) {
  return Boolean(
    curso.aula?.fin ||
      curso.periodo?.fin ||
      curso.matricula?.fin ||
      curso.opcion.oferta.preinscripcion?.fin ||
      curso.opcion.oferta.cierra_el,
  );
}

/** @param {CursoDocumento[]} cursos @param {IdiomaPlan} idioma @param {string} hoy */
function avisoARitmo(cursos, idioma, hoy) {
  const t = ROTULOS_HOJA[idioma];
  const rotulo = cursos.length === 1 ? t.curso : t.cursosPlural;
  const titulo = `${rotulo.charAt(0).toUpperCase()}${rotulo.slice(1)} ${cursos.map((curso) => curso.letra).join(' · ')}`;
  const acceso = cursos.some(conPlazo) ? t.dentroDelPlazo : t.empiezaHoy;
  const descripcion = cursos.every((curso) => disponibleHoy(curso, hoy)) ? acceso : t.consultarAcceso;
  return crear(
    'div',
    { className: 'pe-aviso-a-ritmo' },
    crear('strong', { textContent: titulo }),
    crear('span', { textContent: `${t.ritmo}. ${descripcion}` }),
  );
}

/** @typedef {{eventos:ReturnType<typeof fechasDelCurso>, flexibles:CursoDocumento[], confirmacion:string, idioma:IdiomaPlan}} CalendarioVista */

/** @param {string} fecha @param {CalendarioVista} vista */
function celda(fecha, vista) {
  const { idioma, eventos, flexibles, confirmacion } = vista;
  const partes = partesDelDia(fecha);
  const citas = eventos.filter((evento) => evento.dia === fecha);
  const hoy = fecha === confirmacion;
  const dia = crear('time', { dateTime: fecha, textContent: String(partes.dia) });
  dia.setAttribute('aria-label', fechaCompleta(partes, idioma));
  const ficha = crear(
    'td',
    { role: 'cell' },
    hoy
      ? crear('div', { className: 'pe-marca-hoy' }, dia, crear('span', { textContent: ROTULOS_HOJA[idioma].hoy }))
      : dia,
    ...citas.map(({ letra, etiqueta, hora }) =>
      crear(
        'div',
        { className: 'pe-cita' },
        crear('strong', { textContent: `${letra} · ${etiqueta}` }),
        crear('span', { textContent: hora }),
      ),
    ),
  );
  if (citas.length === 1) {
    ficha.classList.add('pe-dia-clases');
  }
  if (hoy && flexibles.length > 0) {
    ficha.classList.add('pe-dia-a-ritmo');
    ficha.append(avisoARitmo(flexibles, idioma, confirmacion));
  }
  return ficha;
}

/** @param {CalendarioVista} vista */
function rejilla(vista) {
  const { confirmacion, idioma } = vista;
  const { dias, huecos } = diasDelMes(confirmacion);
  const cabecera = Array.from({ length: DIAS_SEMANA }, (_, indice) =>
    crear('th', { role: 'columnheader', scope: 'col', textContent: nombreDelDia(indice + 1, idioma) }),
  );
  /** @type {HTMLTableRowElement[]} */
  const pasadas = [];
  /** @type {HTMLTableRowElement[]} */
  const vigentes = [];
  for (let semana = 0; semana < Math.ceil((dias.length + huecos) / DIAS_SEMANA); semana += 1) {
    const inicio = semana * DIAS_SEMANA - huecos;
    const celdas = Array.from({ length: DIAS_SEMANA }, (_, columna) => {
      const fecha = dias[inicio + columna];
      return fecha ? celda(fecha, vista) : crear('td', { className: 'pe-dia-fuera', role: 'cell' });
    });
    const ultimaFecha = dias[Math.min(inicio + DIAS_SEMANA, dias.length) - 1];
    const destino = ultimaFecha && ultimaFecha < confirmacion ? pasadas : vigentes;
    destino.push(crear('tr', { role: 'row' }, ...celdas));
  }
  const tabla = crear(
    'table',
    { className: 'pe-mes', role: 'table' },
    crear('thead', { role: 'rowgroup' }, crear('tr', { role: 'row' }, ...cabecera)),
    ...(pasadas.length ? [crear('tbody', { className: 'pe-semanas-pasadas', role: 'rowgroup' }, ...pasadas)] : []),
    crear('tbody', { className: 'pe-semanas-vigentes', role: 'rowgroup' }, ...vigentes),
  );
  tabla.setAttribute('aria-labelledby', 'pe-titulo-mes');
  return tabla;
}

/** @param {string|undefined} inicio @param {string} fin @param {string} mesActual @param {IdiomaPlan} idioma */
function comoSigueElPeriodo(inicio, fin, mesActual, idioma) {
  const t = ROTULOS_HOJA[idioma];
  const mes = partesDelDia(`${fin}-01`);
  if (inicio && inicio <= mesActual) {
    const cuando = mesYAnio(mes, idioma);
    const hasta = idioma === 'ca' ? alMesCatalan(cuando) : cuando;
    return `${t.sigueHasta} ${hasta}`;
  }
  const termina = `${t.terminaEn} ${mesYAnioEnFrase(mes, idioma)}`;
  if (!inicio) {
    return termina;
  }
  const empieza = mesYAnioEnFrase(partesDelDia(`${inicio}-01`), idioma);
  const conjuncion = idioma === 'ca' ? 'i' : 'y';
  return `${t.empiezaEn} ${empieza} ${conjuncion} ${termina}`;
}

/** @param {CursoDocumento} curso @param {string} mesActual @param {IdiomaPlan} idioma */
function continuacion(curso, mesActual, idioma) {
  const t = ROTULOS_HOJA[idioma];
  const etiqueta = `${t.elCurso} ${curso.letra}`;
  const inicio = curso.dia?.slice(0, ANIO_MES);
  const fin = curso.periodo?.fin ? diaPublicado(curso.periodo.fin).slice(0, ANIO_MES) : null;
  if (fin && fin > mesActual && inicio !== fin) {
    return `${etiqueta} ${comoSigueElPeriodo(inicio, fin, mesActual, idioma)}.`;
  }
  const meses = [...new Set(fechasDelCurso(curso, idioma).map(({ dia }) => dia.slice(0, ANIO_MES)))]
    .filter((mes) => mes > mesActual)
    .sort();
  if (!meses.length) {
    return null;
  }
  const siguientes = lista(
    meses.map((mes) => mesYAnioEnFrase(partesDelDia(`${mes}-01`), idioma)),
    idioma,
  );
  const accion = inicio && inicio <= mesActual ? t.sigueEn : t.empiezaEn;
  const accionConClases = meses.length > 1 && accion === t.empiezaEn ? t.tieneClasesEn : accion;
  return `${etiqueta} ${accionConClases} ${siguientes}.`;
}

/** @param {PlanElegido} plan @param {CursoDocumento[]} cursos */
export function calendarioDelDocumento(plan, cursos) {
  const { idioma } = plan;
  const t = ROTULOS_HOJA[idioma];
  const eventos = cursos.flatMap((curso) => fechasDelCurso(curso, idioma));
  const confirmacion = fechaIso(partesEnZona(plan.confirmadoEl));
  const flexibles = cursos.filter((curso) => curso.aTuRitmo);
  const leyenda = cursos.map(({ letra, sesiones, aTuRitmo, dia }) => {
    const estado = aTuRitmo ? t.ritmo : t.fechaPendiente;
    const fechaOficial = sesiones.length ? t.publicadas : t.inicio;
    const clase = dia ? 'pe-indicador-clases' : '';
    return crear(
      'li',
      { className: aTuRitmo ? 'pe-indicador-flexible' : clase },
      insignia(letra),
      dia ? fechaOficial : estado,
    );
  });
  const mesActual = confirmacion.slice(0, ANIO_MES);
  const avisos = cursos.map((curso) => continuacion(curso, mesActual, idioma)).filter(Boolean);
  return crear(
    'section',
    { className: 'pe-calendario-mensual' },
    crear('h3', { id: 'pe-titulo-mes', textContent: mesYAnio(partesDelDia(confirmacion), idioma) }),
    rejilla({ eventos, flexibles, confirmacion, idioma }),
    crear('ul', { className: 'pe-leyenda' }, ...leyenda),
    ...avisos.map((aviso) => crear('p', { className: 'pe-nota pe-continuacion', textContent: aviso ?? '' })),
  );
}
