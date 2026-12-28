import type {
  ActividadCibernarium,
  CibernariumDelInforme,
  DatosBarcelonaActiva,
  EdicionCibernarium,
} from '../../../compartido/contratos/tipos-barcelona-activa.ts';
import { compararPorCodigo } from '../../../src/comun/orden.js';
import { compararTexto } from '../../../src/comun/orden-alfabetico.ts';

export type {
  CibernariumDelInforme,
  DatosBarcelonaActiva,
  EdicionCibernarium,
  FormacionCibernarium,
} from '../../../compartido/contratos/tipos-barcelona-activa.ts';

export { fichaDeBarcelonaActiva } from '../../../compartido/utilidades/ficha-de-barcelona-activa.ts';

function enLineaIniciada(actividad: ActividadCibernarium, hoy: string): boolean {
  return actividad.modalidad === 'en-linea' && actividad.inicio <= hoy && actividad.fin > hoy;
}

export function inscripcionAbiertaHoy(actividad: { readonly edicion?: EdicionCibernarium }): boolean {
  const inscripcion = actividad.edicion?.inscripcion;
  return inscripcion?.botonVisible === true && inscripcion.estado === 'abierta';
}

function soloEdicionPropia(actividad: ActividadCibernarium): ActividadCibernarium {
  if (!actividad.edicion || (actividad.edicion.vinculacion as string) === 'id-edicion-publicado') {
    return actividad;
  }
  const { edicion: _otra, ...sinEdicion } = actividad;
  return sinEdicion;
}

function conEdicion(actividad: ActividadCibernarium): ActividadCibernarium {
  const edicion = actividad.edicion;
  if (!edicion) {
    return actividad;
  }
  const dias = edicion.sesiones.map((s) => s.fecha).sort();
  const modalidad =
    edicion.modalidad === 'en-linea' || edicion.modalidad === 'presencial' ? edicion.modalidad : actividad.modalidad;
  return {
    ...actividad,
    modalidad,
    inicio: edicion.disponibilidad?.desde ?? dias[0] ?? actividad.inicio,
    fin: edicion.disponibilidad?.hasta ?? dias.at(-1) ?? actividad.fin,
  };
}

function vigente(actividad: ActividadCibernarium, hoy: string): boolean {
  const edicion = actividad.edicion;
  if (edicion?.plazas === 'sin-plazas') {
    return false;
  }
  if (edicion?.sincronia === 'a-tu-ritmo') {
    return actividad.fin >= hoy;
  }
  if (edicion?.sincronia === 'horario-fijo') {
    return actividad.inicio > hoy;
  }
  return actividad.inicio > hoy || (enLineaIniciada(actividad, hoy) && inscripcionAbiertaHoy(actividad));
}

export function cibernariumDelInforme(
  datos: DatosBarcelonaActiva | undefined,
  hoy: string,
): CibernariumDelInforme | null {
  if (!datos) {
    return null;
  }
  const actividades = datos.cibernarium
    .map(soloEdicionPropia)
    .map(conEdicion)
    .filter((a) => vigente(a, hoy));
  const porTitulo = (a: ActividadCibernarium, b: ActividadCibernarium) => compararTexto(a.titulo, b.titulo, 'ca');
  const proximas = actividades
    .filter((actividad) => actividad.inicio > hoy)
    .sort((a, b) => compararPorCodigo(a.inicio, b.inicio) || porTitulo(a, b));
  const abiertas = actividades
    .filter((actividad) => actividad.inicio <= hoy)
    .sort((a, b) => compararPorCodigo(a.fin, b.fin) || porTitulo(a, b));
  const formaciones = [...proximas, ...abiertas].map(({ id, titulo, inicio, fin, modalidad, edicion }) => ({
    titulo,
    enlace: `${datos.url_actividad}${id}`,
    inicio,
    fin,
    modalidad,
    ...(edicion ? { edicion } : {}),
  }));
  return formaciones.length ? { formaciones, fuente: datos.cita, consulta: datos.consulta } : null;
}
