import type {
  Correspondencia,
  CursoRelacionado,
  DatosConsorci,
  DatosFormacion,
  EspecialidadRelacionada,
  EspecialidadTransversal,
  FormacionRelacionada,
  MomentoCurso,
  ProgramasSepe,
} from '../../../compartido/contratos/tipos-formacion.ts';
import {
  cargarIndice,
  type IndiceVectores,
  similitudCon,
  type VectoresGuardados,
} from '../../../src/comun/vectores.ts';
import { InvarianteRoto } from '../../../src/dominio/errores.ts';
import { nombreLegible } from '../../../src/dominio/nombres-legibles.ts';
import { programaOficial } from './enlaces-comprobados.ts';
import { edicionesDelConsorci, porPrimerCodigo } from './formacion-consorci.ts';
import { ordenDeEnlaces, ordenEspecialidades } from './orden-formacion.ts';
import { esADistancia, esCopiaAntigua, momentoDelCurso, ordenDeConvocatorias } from './vigencia-cursos.ts';

const MIN_OFICIALES = 3;
const MAX_SUGERENCIAS = 4;
const UMBRAL_SUGERENCIA = 0.55;
const CIFRAS_DEL_GRUPO = 4;
const MAX_ESPECIALIDADES_POR_DEFECTO = 8;
const PRECISION_PARECIDO = 1000;
const CORRESPONDENCIA_INE: Readonly<Record<string, Correspondencia>> = {
  '1:1': 'exacta',
  'n:1': 'amplia',
  '1:n': 'estrecha',
  'n:m': 'cercana',
};
interface CorrespondenciaIne {
  cno11: string;
  tipo: string;
}

interface Relevancia {
  especialidades: VectoresGuardados;
  consulta: Float32Array;
}

interface OpcionesFormacion {
  maxEspecialidades?: number;
  maxCursos?: number;
  relevancia?: Relevancia | null;
  consorci?: DatosConsorci | null;
  programas?: ProgramasSepe;
}

interface Enlace {
  relacion: 'ocupacion' | 'incluye' | 'grupo' | 'variante';
  correspondencia: Correspondencia;
  ocupacionOficial?: string;
}
interface Enlaces {
  porCodigoOcupacion: Map<string, Enlace>;
  porGrupo: Map<string, Enlace>;
}
type EspecialidadOficial = DatosFormacion['especialidades'][string];
type CursoOficial = DatosFormacion['cursos'][number];
type MedirParecido = (codigo: string) => number | null;
type EspecialidadDeLaFicha = Pick<EspecialidadRelacionada, 'codigo' | 'nombre' | 'programa'>;
interface EspecialidadDeUnCurso {
  especialidad: EspecialidadDeLaFicha;
  sugerencia: boolean;
}
type EspecialidadDelCurso = (curso: CursoOficial) => EspecialidadDeUnCurso | undefined;

const posicionesPorIndice = new WeakMap<IndiceVectores, Map<string, number>>();

function posicionEn(indice: IndiceVectores, codigo: string): number | undefined {
  const guardadas = posicionesPorIndice.get(indice);
  if (guardadas) {
    return guardadas.get(codigo);
  }
  const posiciones = new Map(indice.ids.map((id, i) => [id, i]));
  posicionesPorIndice.set(indice, posiciones);
  return posiciones.get(codigo);
}

function medidorDeParecido(indice: IndiceVectores | null, consulta: Float32Array | undefined): MedirParecido {
  return (codigo) => {
    const posicion = indice ? posicionEn(indice, codigo) : undefined;
    if (!indice || !consulta || posicion === undefined) {
      return null;
    }
    return similitudCon(indice, posicion, consulta);
  };
}

function mejorEnlace(actual: Enlace | undefined, candidato: Enlace): Enlace {
  return !actual || ordenDeEnlaces(candidato, actual) < 0 ? candidato : actual;
}

function enlaceDirecto(correspondencia: Correspondencia, etiqueta: string): Enlace {
  if (correspondencia === 'exacta' || correspondencia === 'cercana') {
    return { relacion: 'ocupacion', correspondencia };
  }
  const relacion = correspondencia === 'amplia' ? 'incluye' : 'variante';
  return { relacion, correspondencia, ocupacionOficial: nombreLegible(etiqueta) };
}

function grupoDe(codigo: string): string {
  return codigo.slice(0, CIFRAS_DEL_GRUPO);
}

function enlacesDe(codigos: DatosFormacion['ocupaciones'][string]): Enlaces {
  const porCodigoOcupacion = new Map<string, Enlace>();
  const porGrupo = new Map<string, Enlace>();
  for (const [codigo, correspondencia, etiqueta] of codigos) {
    const directo = enlaceDirecto(correspondencia, etiqueta);
    porCodigoOcupacion.set(codigo, mejorEnlace(porCodigoOcupacion.get(codigo), directo));
    if (correspondencia === 'estrecha') {
      continue;
    }
    const grupo = grupoDe(codigo);
    porGrupo.set(grupo, mejorEnlace(porGrupo.get(grupo), { relacion: 'grupo', correspondencia }));
  }
  return { porCodigoOcupacion, porGrupo };
}

function enlacesDelGrupo(correspondencias: readonly CorrespondenciaIne[]): Enlaces {
  const porGrupo = new Map<string, Enlace>();
  for (const { cno11, tipo } of correspondencias) {
    if (!Object.hasOwn(CORRESPONDENCIA_INE, tipo)) {
      throw new InvarianteRoto(`Tipo de correspondencia del INE desconocido: ${tipo} (${cno11})`);
    }
    const candidato: Enlace = { relacion: 'grupo', correspondencia: CORRESPONDENCIA_INE[tipo] as Correspondencia };
    porGrupo.set(cno11, mejorEnlace(porGrupo.get(cno11), candidato));
  }
  return { porCodigoOcupacion: new Map(), porGrupo };
}

function enlaceDeEspecialidad(especialidad: EspecialidadOficial, enlaces: Enlaces): Enlace | undefined {
  let enlace: Enlace | undefined;
  for (const ocupacion of especialidad.ocupaciones) {
    const directo = enlaces.porCodigoOcupacion.get(ocupacion);
    if (directo) {
      enlace = mejorEnlace(enlace, directo);
    }
    const delGrupo = enlaces.porGrupo.get(grupoDe(ocupacion));
    if (delGrupo) {
      enlace = mejorEnlace(enlace, delGrupo);
    }
  }
  return enlace;
}

export function fichaDeEspecialidad(
  codigo: string,
  especialidad: EspecialidadOficial,
  programas: ProgramasSepe | undefined,
): EspecialidadTransversal {
  return {
    codigo,
    nombre: nombreLegible(especialidad.nombre),
    nivel: especialidad.nivel,
    horas: especialidad.horas,
    familia: nombreLegible(especialidad.familia),
    modalidad: especialidad.modalidad,
    programa: programaOficial(codigo, programas),
  };
}

function especialidadesRelacionadas(
  formacion: DatosFormacion,
  enlaces: Enlaces,
  medirParecido: MedirParecido,
  programas: ProgramasSepe | undefined,
): EspecialidadRelacionada[] {
  const relacionadas: EspecialidadRelacionada[] = [];
  for (const [codigo, especialidad] of Object.entries(formacion.especialidades)) {
    const enlace = enlaceDeEspecialidad(especialidad, enlaces);
    if (!enlace) {
      continue;
    }
    relacionadas.push({
      ...fichaDeEspecialidad(codigo, especialidad, programas),
      ...enlace,
      parecido: medirParecido(codigo) ?? undefined,
    });
  }
  return relacionadas.sort(ordenEspecialidades);
}

function sinNombresRepetidos(especialidades: EspecialidadRelacionada[]): EspecialidadRelacionada[] {
  const vistas = new Set<string>();
  return especialidades.filter((especialidad) => {
    const nombre = especialidad.nombre.toLowerCase();
    if (vistas.has(nombre)) {
      return false;
    }
    vistas.add(nombre);
    return true;
  });
}

function sugerencias(
  formacion: DatosFormacion,
  oficiales: EspecialidadRelacionada[],
  medirParecido: MedirParecido,
  programas: ProgramasSepe | undefined,
): EspecialidadRelacionada[] {
  const codigosOficiales = new Set(oficiales.map((especialidad) => especialidad.codigo));
  const nombresVistos = new Set(oficiales.map((especialidad) => especialidad.nombre.toLowerCase()));
  const candidatas = Object.entries(formacion.especialidades)
    .filter(([codigo]) => !codigosOficiales.has(codigo))
    .map(([codigo, especialidad]) => ({ codigo, especialidad, parecido: medirParecido(codigo) ?? 0 }))
    .filter((candidata) => candidata.parecido >= UMBRAL_SUGERENCIA)
    .sort((a, b) => b.parecido - a.parecido);
  const elegidas: EspecialidadRelacionada[] = [];
  for (const { codigo, especialidad, parecido } of candidatas) {
    if (elegidas.length >= MAX_SUGERENCIAS) {
      break;
    }
    const ficha = fichaDeEspecialidad(codigo, especialidad, programas);
    const nombre = ficha.nombre.toLowerCase();
    if (nombresVistos.has(nombre)) {
      continue;
    }
    nombresVistos.add(nombre);
    const parecidoRedondeado = Math.round(parecido * PRECISION_PARECIDO) / PRECISION_PARECIDO;
    elegidas.push({ ...ficha, relacion: 'sugerencia', correspondencia: null, parecido: parecidoRedondeado });
  }
  return elegidas;
}

export function porEspecialidadElegida<E extends EspecialidadDeLaFicha>(
  porCodigo: ReadonlyMap<string, E>,
  esSugerencia: (especialidad: E) => boolean,
): EspecialidadDelCurso {
  return (curso) => {
    for (const codigo of curso.especialidades) {
      const especialidad = porCodigo.get(codigo);
      if (especialidad) {
        return { especialidad, sugerencia: esSugerencia(especialidad) };
      }
    }
    return undefined;
  };
}

function cursoRelacionado(
  curso: CursoOficial,
  { especialidad, sugerencia }: EspecialidadDeUnCurso,
  momento: MomentoCurso,
  comprobado: string,
): CursoRelacionado {
  return {
    id: curso.id,
    nombre: curso.nombre || especialidad.nombre,
    especialidad: especialidad.codigo,
    modalidad: curso.modalidad,
    municipio: curso.municipio,
    inicio: curso.inicio,
    fin: curso.fin,
    horas: curso.horas,
    centro: curso.centro,
    enlace: curso.enlace,
    sugerencia,
    momento,
    destinatarios: curso.destinatarios ?? null,
    comprobado,
    inscripcion: 'sin-verificar',
    aDistancia: esADistancia(curso.modalidad),
    programa: especialidad.programa,
  };
}

export function cursosOfrecidos(
  formacion: DatosFormacion,
  hoy: string,
  especialidadDelCurso: EspecialidadDelCurso,
): CursoRelacionado[] {
  const cursos: CursoRelacionado[] = [];
  for (const curso of formacion.cursos) {
    const momento = momentoDelCurso(curso, hoy);
    const elegida = especialidadDelCurso(curso);
    if (momento === 'terminado' || !elegida) {
      continue;
    }
    cursos.push(cursoRelacionado(curso, elegida, momento, formacion.fecha_cursos));
  }
  return cursos.sort(ordenDeConvocatorias);
}

function formacionConEnlaces(
  formacion: DatosFormacion,
  enlaces: Enlaces,
  hoy: string,
  {
    maxEspecialidades = MAX_ESPECIALIDADES_POR_DEFECTO,
    maxCursos = Number.POSITIVE_INFINITY,
    relevancia = null,
    consorci = null,
    programas,
  }: OpcionesFormacion,
): FormacionRelacionada {
  const indice = relevancia ? cargarIndice(relevancia.especialidades) : null;
  const medirParecido = medidorDeParecido(indice, relevancia?.consulta);
  const relacionadas = especialidadesRelacionadas(formacion, enlaces, medirParecido, programas);
  const especialidades = sinNombresRepetidos(relacionadas);
  if (relevancia && especialidades.length < MIN_OFICIALES) {
    especialidades.push(...sugerencias(formacion, especialidades, medirParecido, programas));
  }
  const porCodigo = new Map(
    [...relacionadas, ...especialidades].map((especialidad) => [especialidad.codigo, especialidad]),
  );
  const deUnaSugerencia = (especialidad: EspecialidadRelacionada): boolean => especialidad.relacion === 'sugerencia';
  const cursos = cursosOfrecidos(formacion, hoy, porEspecialidadElegida(porCodigo, deUnaSugerencia));
  const relacionada: FormacionRelacionada = {
    especialidades: especialidades.slice(0, maxEspecialidades),
    totalEspecialidades: especialidades.length,
    cursos: cursos.slice(0, maxCursos),
    fechaCursos: formacion.fecha_cursos,
    copiaAntigua: esCopiaAntigua(formacion.fecha_cursos, hoy),
    fuentes: [formacion.fuentes.sepe, formacion.fuentes.soc, formacion.fuentes.eures],
  };
  if (!consorci) {
    return relacionada;
  }
  const ediciones = edicionesDelConsorci(consorci, porPrimerCodigo(porCodigo.values()), hoy, porCodigo.keys());
  return { ...relacionada, fuentes: [...relacionada.fuentes, consorci.fuente], consorci: ediciones };
}

export function formacionPara(
  formacion: DatosFormacion,
  esco: string,
  hoy: string,
  opciones: OpcionesFormacion = {},
): FormacionRelacionada {
  return formacionConEnlaces(formacion, enlacesDe(formacion.ocupaciones[esco] ?? []), hoy, opciones);
}

export function formacionDelGrupo(
  formacion: DatosFormacion,
  correspondencias: readonly CorrespondenciaIne[],
  hoy: string,
  opciones: OpcionesFormacion = {},
): FormacionRelacionada {
  const relacionada = formacionConEnlaces(formacion, enlacesDelGrupo(correspondencias), hoy, opciones);
  const fuentes = relacionada.fuentes.filter((fuente) => fuente !== formacion.fuentes.eures);
  return { ...relacionada, fuentes, nivel: 'grupo' };
}
