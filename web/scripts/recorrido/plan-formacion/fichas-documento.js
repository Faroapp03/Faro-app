import { dibujoDelQr } from '../../codigo-qr.js';
import { crear } from '../../dom.js';
import { diaDeAgenda, partesDelDia } from '../../fechas.js';
import { insignia } from './calendario-documento.js';
import { contactoDeOpcion } from './contactos-proveedores.js';
import { diaPublicado, horasDeClase } from './datos-documento.js';
import {
  avisosPorConfirmar,
  conocido,
  etiquetaDeIdioma,
  textoDeComprobacion,
  textoDelLimite,
  tituloDelCurso,
} from './ficha-oferta.js';
import { ROTULOS_HOJA } from './rotulos-hoja.js';
import { fechaDelPlan, fechaEnBarcelona, fechaOficial, fechaOficialEnFrase } from './textos-documento.js';

/** @import { PeriodoCalendario } from '../../../../src/catalogo-cursos/contrato.ts' */
/** @import { IdiomaPlan } from './contrato.js' */
/** @import { CursoDocumento } from './datos-documento.js' */

/** @param {string} url @param {string} texto */
function enlacePublico(url, texto) {
  const destino = new URL(url);
  if (!['http:', 'https:'].includes(destino.protocol)) {
    throw new TypeError('Enlace público no válido');
  }
  return crear('a', {
    className: 'pe-enlace',
    href: destino.href,
    textContent: texto,
    target: '_blank',
    rel: 'noopener noreferrer',
  });
}

const MAX_BYTES_QR = 2_000;

/** @param {string} url @param {IdiomaPlan} idioma */
function codigoQr(url, idioma) {
  if (!document.createElementNS || new TextEncoder().encode(url).length > MAX_BYTES_QR) {
    return [];
  }
  const { lado, trazado } = dibujoDelQr(url);
  const espacio = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(espacio, 'svg');
  svg.setAttribute('viewBox', `0 0 ${lado} ${lado}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(espacio, 'path');
  path.setAttribute('d', trazado);
  svg.append(path);
  return [crear('div', { className: 'pe-qr' }, svg, crear('span', { textContent: ROTULOS_HOJA[idioma].qr }))];
}

/** @param {PeriodoCalendario} periodo @param {IdiomaPlan} idioma */
function fechasDelPeriodo({ inicio, fin }, idioma) {
  return [inicio && fechaOficialEnFrase(inicio, idioma, 'desde'), fin && fechaOficialEnFrase(fin, idioma, 'hasta')]
    .filter(Boolean)
    .join(' ');
}

/**
 * @param {CursoDocumento} curso
 * @param {IdiomaPlan} idioma
 */
function clasesPublicadas(curso, idioma) {
  /** @type {Map<string,string[]>} */
  const horarios = new Map();
  for (const sesion of curso.sesiones) {
    const horario = horasDeClase(sesion) ?? ROTULOS_HOJA[idioma].horaPendiente;
    const fechas = horarios.get(horario) ?? [];
    fechas.push(
      sesion.inicio
        ? diaDeAgenda(partesDelDia(diaPublicado(sesion.inicio)), idioma)
        : ROTULOS_HOJA[idioma].fechaPendiente,
    );
    horarios.set(horario, fechas);
  }
  return Array.from(horarios, ([horario, fechas]) => `${fechas.join(' · ')} · ${horario}`);
}

/** @param {CursoDocumento} curso @param {IdiomaPlan} idioma */
function inscripcion(curso, idioma) {
  const t = ROTULOS_HOJA[idioma];
  const registro = conocido(curso.opcion.oferta.hechos.requiere_registro_previo);
  const preinscripcion = curso.opcion.oferta.preinscripcion;
  const ventana = preinscripcion ?? curso.matricula;
  const fechas = ventana && fechasDelPeriodo(ventana, idioma);
  const edicion = curso.opcion.oferta.unidad.tipo === 'edicion' && curso.dia;
  const registroPendiente = registro === false ? t.sinRegistro : t.revisarRegistro;
  return [
    registro === true || preinscripcion ? t.inscripcionPrevia : registroPendiente,
    fechas,
    edicion && `${t.eligeEdicion} ${fechaDelPlan(edicion, idioma)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** @param {CursoDocumento} curso @param {IdiomaPlan} idioma */
function datosDeAcceso(curso, idioma) {
  const t = ROTULOS_HOJA[idioma];
  const { opcion } = curso;
  const modalidad = conocido(opcion.oferta.hechos.modalidad);
  const sede =
    opcion.oferta.preinscripcion?.centro ||
    (modalidad === 'presencial' || modalidad === 'mixta' ? t.consultarSede : '');
  const idiomaCurso = etiquetaDeIdioma(opcion, idioma);
  const formato = [modalidad && curso.modalidad, curso.aTuRitmo && t.ritmo, idiomaCurso].filter(Boolean).join(' · ');
  return [
    [t.matricula, inscripcion(curso, idioma)],
    [t.sesion, clasesPublicadas(curso, idioma).join(' / ')],
    [t.periodo, curso.periodo && fechasDelPeriodo(curso.periodo, idioma)],
    [t.aula, curso.aula && fechasDelPeriodo(curso.aula, idioma)],
    [t.sede, sede],
    [t.formato, formato],
    [t.duracion, curso.duracion ?? t.duracionDesconocida],
  ].flatMap(([rotulo, valor]) =>
    rotulo && valor ? [crear('dt', { textContent: rotulo }), crear('dd', { textContent: valor })] : [],
  );
}

/** @param {CursoDocumento} curso @param {IdiomaPlan} idioma */
export function pasoParaEmpezar(curso, idioma) {
  const t = ROTULOS_HOJA[idioma];
  const { opcion, letra } = curso;
  const sinFecha = curso.aTuRitmo ? t.ritmo : t.fechaPendiente;
  const fecha = curso.comienzo ? fechaOficial(curso.comienzo, idioma) : sinFecha;
  const infoSinFecha = curso.aTuRitmo ? t.flexible : '';
  const detalle = curso.dia ? t.inicio : infoSinFecha;
  const avisos = avisosPorConfirmar(
    { ...opcion, porConfirmar: opcion.porConfirmar.filter((dato) => dato === 'modalidad') },
    idioma,
  );
  const limite = !curso.aula && !curso.periodo && !curso.sesiones.length ? textoDelLimite(opcion, idioma) : null;
  if (limite) {
    avisos.push(limite);
  }
  const incidencia = opcion.oferta.incidencia_enlace_el;
  if (incidencia) {
    avisos.push(`${t.enlacePendiente} (${fechaEnBarcelona(incidencia, idioma)})`);
  }
  return crear(
    'li',
    { className: `pe-paso pe-curso-${letra}` },
    crear('div', { className: 'pe-cuando' }, crear('strong', { textContent: fecha }), detalle),
    crear(
      'article',
      { className: 'pe-ficha-compacta' },
      crear(
        'div',
        { className: 'pe-ficha-cuerpo' },
        crear('h3', {}, insignia(letra), tituloDelCurso(opcion)),
        crear('p', { className: 'pe-proveedor', textContent: opcion.proveedor }),
        crear('dl', {}, ...datosDeAcceso(curso, idioma)),
        enlacePublico(opcion.oferta.url, t.ficha),
        ...avisos.map((aviso) => crear('p', { className: 'pe-nota', textContent: aviso })),
        crear('p', { className: 'pe-nota', textContent: textoDeComprobacion(opcion, idioma) }),
      ),
      ...codigoQr(opcion.oferta.url, idioma),
    ),
  );
}

/** @param {CursoDocumento} curso @param {string[]} letras @param {IdiomaPlan} idioma */
function contactoDelCurso(curso, letras, idioma) {
  const t = ROTULOS_HOJA[idioma];
  const contacto = contactoDeOpcion(curso.opcion);
  const telefono = contacto?.telefono;
  const correo = contacto?.correo;
  return crear(
    'div',
    { className: 'pe-entidad' },
    crear('h4', {}, ...letras.map(insignia), curso.opcion.proveedor),
    ...(telefono ? [crear('a', { href: `tel:${telefono.replace(/[^+\d]/g, '')}`, textContent: telefono })] : []),
    ...(correo ? [crear('a', { href: `mailto:${correo}`, textContent: correo })] : []),
    contacto
      ? enlacePublico(contacto.url, contacto.url.replace(/^https:\/\/(?:www\.)?/u, ''))
      : enlacePublico(curso.opcion.oferta.url, t.contactoFicha),
    ...(contacto
      ? [
          crear('p', {
            className: 'pe-nota',
            textContent: `${t.contactoRevisado} · ${fechaDelPlan(contacto.comprobadoEl, idioma)}`,
          }),
        ]
      : []),
  );
}

/** @param {CursoDocumento[]} cursos @param {IdiomaPlan} idioma */
export function contactosDelDocumento(cursos, idioma) {
  /** @type {Map<string,CursoDocumento[]>} */
  const entidades = new Map();
  for (const curso of cursos) {
    const clave = contactoDeOpcion(curso.opcion)?.url ?? curso.opcion.oferta.url;
    const mismos = entidades.get(clave) ?? [];
    mismos.push(curso);
    entidades.set(clave, mismos);
  }
  return crear(
    'section',
    { className: 'pe-contactos' },
    crear('h3', { textContent: ROTULOS_HOJA[idioma].ayuda }),
    crear(
      'div',
      { className: 'pe-entidades' },
      ...Array.from(entidades.values(), ([primero, ...otros]) =>
        primero
          ? contactoDelCurso(
              primero,
              [primero, ...otros].map((curso) => curso.letra),
              idioma,
            )
          : '',
      ),
    ),
  );
}
