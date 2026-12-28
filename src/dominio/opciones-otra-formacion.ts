import { itinerarioCitilab } from '../../compartido/utilidades/orden-de-convocatorias.ts';
import type { CursoAbierto, CursoCitilab, NivelAbierto, TramoCitilab } from '../../motores/cursos/src/index.ts';
import { AMBITO_TRANSVERSAL, RELACION_PARA_IR_MAS_ALLA, RELACION_TRANSVERSAL } from './aprendizaje.ts';
import type { OpcionAprendizaje, OtraFormacion } from './tipos-informe.ts';

const NIVELES_PARA_EMPEZAR: ReadonlySet<NivelAbierto> = new Set(['iniciacion', 'A1', 'A2']);
const SIN_CONTACTO_NI_PREVISTA = {
  web: null,
  correo: null,
  telefono: null,
  entidadesQueLaOfrecen: null,
  edicionesSinFecha: null,
} as const;

const MODALIDAD: Readonly<Record<'ca' | 'es', { enLinea: string; presencial: string }>> = Object.freeze({
  ca: { enLinea: 'En línia', presencial: 'Presencial' },
  es: { enLinea: 'En línea', presencial: 'Presencial' },
});

function modalidadEn(idioma: string): (typeof MODALIDAD)['es'] {
  return idioma === 'ca' ? MODALIDAD.ca : MODALIDAD.es;
}

function horasDe(horas: number | null): string {
  return horas === null ? '' : String(horas).replace('.', ',');
}

function opcionCitilab(curso: CursoCitilab, relacion: string, consultado: string): OpcionAprendizaje {
  const { coste } = curso;
  const rotulos = modalidadEn('ca');
  return {
    id: `${AMBITO_TRANSVERSAL}:citilab:${curso.id}`,
    grupo: AMBITO_TRANSVERSAL,
    tipo: 'curso',
    fuente: 'citilab',
    nombre: curso.titulo,
    idioma: 'ca',
    enlace: curso.enlace,
    modalidad: curso.modalidad === null ? '' : rotulos[curso.modalidad === 'en-linea' ? 'enLinea' : 'presencial'],
    horas: horasDe(curso.horas),
    municipio: curso.lugar?.municipio ?? null,
    centro: curso.lugar?.nombre ?? 'Citilab',
    inicio: curso.inicio,
    fin: curso.fin,
    coste: coste.gratuito === true ? 0 : coste.precio_eur,
    relacion,
    adecuacion: 'sin-verificar',
    inscripcion: 'sin-verificar',
    momento: curso.momento === 'por-iniciar' ? 'por-iniciar' : 'iniciado',
    destinatarios: null,
    comprobado: consultado,
    aDistancia: curso.modalidad === null ? null : curso.modalidad === 'en-linea',
    ...SIN_CONTACTO_NI_PREVISTA,
  };
}

function opcionAbierta(curso: CursoAbierto): OpcionAprendizaje {
  return {
    id: `${AMBITO_TRANSVERSAL}:abierta:${curso.id}`,
    grupo: AMBITO_TRANSVERSAL,
    tipo: 'curso',
    fuente: 'abierta',
    nombre: curso.titulo,
    idioma: curso.idioma,
    enlace: curso.enlace,
    modalidad: modalidadEn(curso.idioma).enLinea,
    horas: horasDe(curso.horas),
    municipio: null,
    centro: curso.entidad,
    inicio: null,
    fin: curso.fin,
    coste: 0,
    relacion: NIVELES_PARA_EMPEZAR.has(curso.nivel) ? RELACION_TRANSVERSAL : RELACION_PARA_IR_MAS_ALLA,
    adecuacion: 'sin-verificar',
    inscripcion: 'sin-verificar',
    momento: null,
    destinatarios: null,
    comprobado: curso.comprobado,
    aDistancia: true,
    ...SIN_CONTACTO_NI_PREVISTA,
  };
}

export function opcionesDeOtraFormacion({ citilab, formacionAbierta }: OtraFormacion): OpcionAprendizaje[] {
  const delItinerario = (tramo: Exclude<TramoCitilab, null>, relacion: string) => {
    if (!citilab) {
      return [];
    }
    return itinerarioCitilab(citilab, tramo).map((curso) => opcionCitilab(curso, relacion, citilab.consultado));
  };
  return [
    ...delItinerario('para-empezar', RELACION_TRANSVERSAL),
    ...delItinerario('para-ir-mas-alla', RELACION_PARA_IR_MAS_ALLA),
    ...(formacionAbierta?.publica ?? []).map(opcionAbierta),
    ...(formacionAbierta?.noPublica ?? []).map(opcionAbierta),
  ];
}
