import { CATALOGO_SEPE } from '../../compartido/contratos/formacion-del-informe.ts';
import type {
  CursoRelacionado,
  EdicionRelacionada,
  EspecialidadTransversal,
  FormacionDelInforme,
  FormacionRelacionada,
  FormacionTransversal,
  TramoTransversal,
} from '../../motores/cursos/src/index.ts';
import { huella } from '../comun/huella.ts';
import type { Idioma } from '../comun/idioma.ts';
import { compararPorCodigo } from '../comun/orden.js';
import { InvarianteRoto } from './errores.ts';
import { textosDelInforme } from './lengua.ts';
import type { OcupacionConfirmada } from './ocupacion-confirmada.ts';
import type { Entrada, TareaEntrada } from './tipos-entrada.ts';
import type { CatalogoAprendizaje, ObjetivoPropuesto, OpcionAprendizaje, TareaInforme } from './tipos-informe.ts';
import type { Datos } from './tipos-paquete.ts';

export const AMBITO_TRANSVERSAL = 'transversal';
export const RELACION_TRANSVERSAL = 'transversal';
export const RELACION_PARA_IR_MAS_ALLA = 'transversal-mas-alla';
const MAX_CONVOCATORIAS_EN_EL_PLAN = 6;
const SIN_CONTACTO: Pick<OpcionAprendizaje, 'aDistancia' | 'web' | 'correo' | 'telefono'> = {
  aDistancia: null,
  web: null,
  correo: null,
  telefono: null,
};
type OfertaPrevista = FormacionDelInforme['ofertaPrevista'];
const SIN_OFERTA_PREVISTA: Pick<OpcionAprendizaje, 'entidadesQueLaOfrecen' | 'edicionesSinFecha'> = {
  entidadesQueLaOfrecen: null,
  edicionesSinFecha: null,
};

function huellaDelContexto(original: TareaEntrada, tarea: TareaInforme, ocupacion: OcupacionConfirmada): string {
  const referencia = original.referencia;
  const competencias = tarea.competencias.map((competencia): [string, string, string] => [
    competencia.uri,
    competencia.relacion,
    competencia.alcance ?? 'ocupacion',
  ]);
  competencias.sort((a, b) => compararPorCodigo(a[0], b[0]));
  return huella(
    JSON.stringify({
      texto: referencia ? null : original.texto,
      referencia: referencia ? [referencia.tareaOit, referencia.relacion] : null,
      ocupacion: [ocupacion.esco, ocupacion.isco08, ocupacion.secundario],
      competencias,
    }),
  );
}

function objetivosDe(
  tareas: TareaInforme[],
  entrada: Entrada,
  ocupacion: OcupacionConfirmada,
  idioma: Idioma,
): ObjetivoPropuesto[] {
  const porId = new Map(tareas.map((tarea) => [tarea.id, tarea]));
  const { objetivos: titulos } = textosDelInforme(idioma);
  return entrada.tareas.flatMap((original): ObjetivoPropuesto[] => {
    const tarea = porId.get(original.id);
    if (!tarea) {
      throw new InvarianteRoto(`Tarea sin informe de aprendizaje: ${original.id}`);
    }
    const grupo = tarea.referencia?.isco08 ?? ocupacion.isco08;
    const firma = huellaDelContexto(original, tarea, ocupacion);
    return (['profesional', 'ia'] as const).map((tipo) => ({
      id: `${tarea.id}:${tipo}`,
      huella: firma,
      tarea: { id: tarea.id, texto: tarea.texto, referencia: tarea.referencia?.tareaOit ?? null },
      grupo,
      ambitos: tipo === 'ia' ? [grupo, AMBITO_TRANSVERSAL] : [grupo],
      tipo,
      titulo: titulos[tipo](tarea.texto),
      competencias: tipo === 'profesional' ? tarea.competencias : [],
    }));
  });
}

function opcionEspecialidad(
  especialidad: EspecialidadTransversal,
  { ambito, relacion }: { ambito: string; relacion: string },
  previstas: OfertaPrevista,
): OpcionAprendizaje {
  const prevista = previstas && Object.hasOwn(previstas, especialidad.codigo) ? previstas[especialidad.codigo] : null;
  return {
    id: `${ambito}:sepe:${especialidad.codigo}`,
    grupo: ambito,
    tipo: 'especialidad',
    fuente: 'sepe',
    nombre: especialidad.nombre,
    idioma: 'es',
    enlace: especialidad.programa?.enlace ?? CATALOGO_SEPE,
    modalidad: especialidad.modalidad,
    horas: especialidad.horas,
    municipio: null,
    centro: null,
    inicio: null,
    fin: null,
    coste: null,
    relacion,
    adecuacion: 'sin-verificar',
    inscripcion: 'no-aplica',
    momento: null,
    destinatarios: null,
    comprobado: null,
    ...SIN_CONTACTO,
    entidadesQueLaOfrecen: previstas ? (prevista?.entidades ?? 0) : null,
    edicionesSinFecha: previstas ? (prevista?.sinFecha ?? 0) : null,
  };
}

function opcionCurso(curso: CursoRelacionado, ambito: string, relacion: string): OpcionAprendizaje {
  return {
    id: `${ambito}:soc:${curso.id}`,
    grupo: ambito,
    tipo: 'curso',
    fuente: 'soc',
    nombre: curso.nombre,
    idioma: 'ca',
    enlace: curso.enlace,
    modalidad: curso.modalidad,
    horas: curso.horas,
    municipio: curso.municipio,
    centro: curso.centro,
    inicio: curso.inicio,
    fin: curso.fin,
    coste: null,
    relacion,
    adecuacion: 'sin-verificar',
    inscripcion: 'sin-verificar',
    momento: curso.momento,
    destinatarios: curso.destinatarios,
    comprobado: curso.comprobado,
    ...SIN_CONTACTO,
    ...SIN_OFERTA_PREVISTA,
  };
}

function opcionEdicion(edicion: EdicionRelacionada, ambito: string, relacion: string): OpcionAprendizaje {
  return {
    id: `${ambito}:consorci:${edicion.id}`,
    grupo: ambito,
    tipo: 'curso',
    fuente: 'consorci',
    nombre: edicion.nombre,
    idioma: 'ca',
    enlace: null,
    modalidad: edicion.modalidad,
    horas: edicion.horas,
    municipio: edicion.municipio,
    centro: edicion.contacto.entidad,
    inicio: edicion.inicio,
    fin: edicion.fin,
    coste: null,
    relacion,
    adecuacion: 'sin-verificar',
    inscripcion: 'sin-verificar',
    momento: edicion.momento,
    destinatarios: edicion.destinatarios,
    comprobado: edicion.comprobado,
    aDistancia: edicion.aDistancia,
    web: edicion.contacto.web,
    correo: edicion.contacto.correo,
    telefono: edicion.contacto.telefono,
    ...(edicion.contacto.contacto_oficial ? { contactoOficial: edicion.contacto.contacto_oficial } : {}),
    ...SIN_OFERTA_PREVISTA,
  };
}

function opcionesDe(
  formacion: FormacionRelacionada | null,
  grupo: string,
  previstas: OfertaPrevista,
): OpcionAprendizaje[] {
  if (!formacion) {
    return [];
  }
  const relacion = (convocatoria: { sugerencia: boolean }) => (convocatoria.sugerencia ? 'sugerencia' : 'ocupacional');
  const ediciones = formacion.consorci;
  return [
    ...formacion.especialidades.map((especialidad) =>
      opcionEspecialidad(especialidad, { ambito: grupo, relacion: especialidad.relacion }, previstas),
    ),
    ...formacion.cursos
      .slice(0, MAX_CONVOCATORIAS_EN_EL_PLAN)
      .map((curso) => opcionCurso(curso, grupo, relacion(curso))),
    ...(ediciones?.ediciones ?? [])
      .slice(0, MAX_CONVOCATORIAS_EN_EL_PLAN)
      .map((edicion) => opcionEdicion(edicion, grupo, relacion(edicion))),
  ];
}

function opcionesDelTramo(tramo: TramoTransversal, relacion: string, previstas: OfertaPrevista): OpcionAprendizaje[] {
  const ambito = { ambito: AMBITO_TRANSVERSAL, relacion };
  return [
    ...tramo.especialidades.map((especialidad) => opcionEspecialidad(especialidad, ambito, previstas)),
    ...tramo.cursos.map((curso) => opcionCurso(curso, AMBITO_TRANSVERSAL, relacion)),
    ...tramo.ediciones.map((edicion) => opcionEdicion(edicion, AMBITO_TRANSVERSAL, relacion)),
  ];
}

function opcionesTransversales(
  transversal: FormacionTransversal | null,
  delConsorci: OfertaPrevista,
): OpcionAprendizaje[] {
  if (!transversal) {
    return [];
  }
  const masAlla = transversal.paraIrMasAlla;
  return [
    ...opcionesDelTramo(transversal, RELACION_TRANSVERSAL, delConsorci),
    ...(masAlla ? opcionesDelTramo(masAlla, RELACION_PARA_IR_MAS_ALLA, delConsorci) : []),
  ];
}

function fuentesTransversalesDe(transversal: FormacionTransversal | null, datos: Datos): string[] {
  if (!transversal || !datos.formacion) {
    return [];
  }
  const delConsorci = transversal.fuenteConsorci ? [transversal.fuenteConsorci] : [];
  return [datos.formacion.fuentes.sepe, datos.formacion.fuentes.soc, ...delConsorci];
}

function opcionesDeOtrosGrupos(
  grupos: string[],
  { otrosGrupos, ofertaPrevista }: Pick<ContextoDelCatalogo, 'otrosGrupos' | 'ofertaPrevista'>,
): { opciones: OpcionAprendizaje[]; fuentes: string[] } {
  const porGrupo = new Map(otrosGrupos.map((otro) => [otro.grupo, otro.formacion]));
  const deCadaGrupo = grupos.flatMap((grupo) => {
    const formacion = porGrupo.get(grupo);
    return formacion ? [{ grupo, formacion }] : [];
  });
  return {
    opciones: deCadaGrupo.flatMap(({ grupo, formacion: delGrupo }) => opcionesDe(delGrupo, grupo, ofertaPrevista)),
    fuentes: deCadaGrupo.flatMap(({ formacion: delGrupo }) => delGrupo.fuentes),
  };
}

export interface ContextoDelCatalogo {
  ocupacion: OcupacionConfirmada;
  tareas: TareaInforme[];
  formacion: FormacionRelacionada | null;
  transversal: FormacionTransversal | null;
  otrasOpciones: OpcionAprendizaje[];
  otrosGrupos: FormacionDelInforme['otrosGrupos'];
  ofertaPrevista: OfertaPrevista;
}

export function catalogoAprendizaje(
  entrada: Entrada,
  datos: Datos,
  contexto: ContextoDelCatalogo,
  idioma: Idioma,
): CatalogoAprendizaje {
  const { ocupacion, tareas, formacion, transversal } = contexto;
  const objetivos = objetivosDe(tareas, entrada, ocupacion, idioma);
  const otros = [
    ...new Set([...(ocupacion.secundario ? [ocupacion.secundario] : []), ...objetivos.map(({ grupo }) => grupo)]),
  ].filter((grupo) => grupo !== ocupacion.isco08);
  const otrosGrupos = opcionesDeOtrosGrupos(otros, contexto);
  const transversales = opcionesTransversales(transversal, contexto.ofertaPrevista);
  const fuentesTransversales = fuentesTransversalesDe(transversal, datos);
  return {
    version: 3,
    idioma,
    fecha: entrada.fecha,
    fechaCursos: datos.formacion?.fecha_cursos ?? null,
    objetivos,
    opciones: [
      ...opcionesDe(formacion, ocupacion.isco08, contexto.ofertaPrevista),
      ...otrosGrupos.opciones,
      ...transversales,
      ...contexto.otrasOpciones,
    ],
    fuentes: [...new Set([...(formacion?.fuentes ?? []), ...otrosGrupos.fuentes, ...fuentesTransversales])].map(
      (texto) => ({ texto, idioma: 'es' }),
    ),
  };
}
