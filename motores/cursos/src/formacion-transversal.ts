import type {
  CertificacionActic,
  CertificacionDelTramo,
  CursoRelacionado,
  DatosActic,
  DatosConsorci,
  DatosFormacion,
  EdicionRelacionada,
  EspecialidadTransversal,
  FormacionTransversal,
  PrevistaRelacionada,
  ProgramasSepe,
  TramoTransversal,
} from '../../../compartido/contratos/tipos-formacion.ts';
import { compararPorCodigo } from '../../../src/comun/orden.js';
import { InvarianteRoto } from '../../../src/dominio/errores.ts';
import {
  CRITERIO_VIGENTE,
  type CriterioDigitalTransversal,
  NIVELES_ACTIC_DEL_TRAMO,
  type TramoDelBloque,
  tramoDelBloque,
} from './criterio-digital-transversal.ts';
import { cursosOfrecidos, fichaDeEspecialidad, porEspecialidadElegida } from './formacion.ts';
import { edicionesDelConsorci, porPrimerCodigo, primerCodigo, programadasSinFecha } from './formacion-consorci.ts';

interface OpcionesTransversal {
  criterio?: CriterioDigitalTransversal;
  consorci?: DatosConsorci | null;
  programas?: ProgramasSepe;
  actic?: DatosActic | null;
}

type OfertaDelTramo = Pick<TramoTransversal, 'cursos' | 'ediciones' | 'previstas'>;

function certificacionDelTramo(actic: DatosActic, tramo: TramoDelBloque): CertificacionDelTramo {
  const claves: readonly string[] = NIVELES_ACTIC_DEL_TRAMO[tramo];
  const niveles = actic.niveles.filter((nivel) => claves.includes(nivel.clave));
  if (!niveles.length) {
    throw new InvarianteRoto(`La ACTIC del paquete no trae ningún nivel del tramo ${tramo}`);
  }
  return { niveles, minutos: Math.max(...niveles.map((nivel) => nivel.minutos)) };
}

function certificacionActic(actic: DatosActic): CertificacionActic {
  return {
    paraEmpezar: certificacionDelTramo(actic, 'para-empezar'),
    paraIrMasAlla: certificacionDelTramo(actic, 'para-ir-mas-alla'),
    enlace: actic.enlace,
    vigenteDesde: actic.modelo.vigente_desde,
    areas: actic.areas.length,
    exencionDesempleo: actic.prueba.exencion.includes('desempleo'),
    fuente: actic.fuentes.actic,
  };
}

function especialidadesDeLosTramos(
  formacion: DatosFormacion,
  criterio: CriterioDigitalTransversal,
  programas: ProgramasSepe | undefined,
): Record<TramoDelBloque, EspecialidadTransversal[]> {
  const tramos: Record<TramoDelBloque, EspecialidadTransversal[]> = { 'para-empezar': [], 'para-ir-mas-alla': [] };
  for (const [codigo, especialidad] of Object.entries(formacion.especialidades)) {
    const tramo = tramoDelBloque(codigo, especialidad, criterio);
    if (tramo) {
      tramos[tramo].push(fichaDeEspecialidad(codigo, especialidad, programas));
    }
  }
  for (const especialidades of Object.values(tramos)) {
    especialidades.sort((a, b) => compararPorCodigo(a.codigo, b.codigo));
  }
  return tramos;
}

function noEsSugerencia(): boolean {
  return false;
}

function ofertaDe(
  formacion: DatosFormacion,
  especialidades: EspecialidadTransversal[],
  hoy: string,
  consorci: DatosConsorci | null,
): OfertaDelTramo {
  const delPrimerCodigo = new Map(
    especialidades.map((especialidad) => [primerCodigo(especialidad.codigo), especialidad]),
  );
  const cursos = cursosOfrecidos(formacion, hoy, porEspecialidadElegida(delPrimerCodigo, noEsSugerencia));
  if (!consorci) {
    return { cursos, ediciones: [], previstas: [] };
  }
  const codigos = especialidades.map((especialidad) => especialidad.codigo);
  const { ediciones, previstas } = edicionesDelConsorci(consorci, porPrimerCodigo(especialidades), hoy, codigos);
  return { cursos, ediciones, previstas };
}

function tramoDe(
  especialidades: EspecialidadTransversal[],
  { cursos, ediciones, previstas }: OfertaDelTramo,
  consorci: DatosConsorci | null,
): TramoTransversal {
  const sinFecha = consorci
    ? especialidades.reduce((suma, especialidad) => suma + programadasSinFecha(consorci, especialidad.codigo), 0)
    : 0;
  return { especialidades, cursos, ediciones, previstas, programadasSinFecha: sinFecha };
}

function paraIrMasAlla(
  formacion: DatosFormacion,
  candidatas: EspecialidadTransversal[],
  hoy: string,
  consorci: DatosConsorci | null,
): TramoTransversal | null {
  const oferta = ofertaDe(formacion, candidatas, hoy, consorci);
  const convocatorias: readonly (CursoRelacionado | EdicionRelacionada | PrevistaRelacionada)[] = [
    ...oferta.cursos,
    ...oferta.ediciones,
    ...oferta.previstas,
  ];
  const conOferta = new Set(convocatorias.map((convocatoria) => convocatoria.especialidad));
  const ofrecidas = candidatas.filter((especialidad) => conOferta.has(especialidad.codigo));
  return ofrecidas.length ? tramoDe(ofrecidas, oferta, consorci) : null;
}

export function formacionDigitalTransversal(
  formacion: DatosFormacion,
  hoy: string,
  { criterio = CRITERIO_VIGENTE, consorci = null, programas, actic = null }: OpcionesTransversal = {},
): FormacionTransversal {
  const tramos = especialidadesDeLosTramos(formacion, criterio, programas);
  const deParaEmpezar = tramos['para-empezar'];
  const paraEmpezar = tramoDe(deParaEmpezar, ofertaDe(formacion, deParaEmpezar, hoy, consorci), consorci);
  const masAlla = paraIrMasAlla(formacion, tramos['para-ir-mas-alla'], hoy, consorci);
  const citaElConsorci = [paraEmpezar, masAlla].some(
    (tramo) => tramo !== null && tramo.ediciones.length + tramo.previstas.length > 0,
  );
  return {
    ...paraEmpezar,
    paraIrMasAlla: masAlla,
    certificacion: actic ? certificacionActic(actic) : null,
    fuenteConsorci: consorci && citaElConsorci ? consorci.fuente : null,
    buscadorConsorci: consorci ? consorci.buscador : null,
  };
}
