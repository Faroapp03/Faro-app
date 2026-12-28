import type {
  CitilabDelInforme,
  CursoCitilab,
  CursoCitilabOficial,
  DatosCitilab,
  MomentoCitilab,
  TramoCitilab,
} from '../../../compartido/contratos/tipos-citilab.ts';
import { compararPorCodigo } from '../../../src/comun/orden.js';
import { compararTexto } from '../../../src/comun/orden-alfabetico.ts';
import type { OfertaDeFormacion } from './oferta-de-formacion.ts';
import { esCopiaAntigua } from './vigencia-cursos.ts';

const TEMA_DIGITAL = 'competencies-digitals';
const ORDEN_MOMENTO: Readonly<Record<MomentoCitilab, number>> = {
  'por-iniciar': 0,
  iniciado: 1,
  periodico: 2,
  consultar: 3,
};

export function momentoCitilab(
  curso: Pick<CursoCitilabOficial, 'inicio' | 'fin' | 'periodico'>,
  hoy: string,
): MomentoCitilab {
  const { inicio, fin } = curso;
  if (inicio && inicio > hoy) {
    return 'por-iniciar';
  }
  if (inicio && fin && fin >= hoy) {
    return 'iniciado';
  }
  if (!inicio && !fin && curso.periodico) {
    return 'periodico';
  }
  return 'consultar';
}

export function tramoCitilab(
  curso: Pick<CursoCitilabOficial, 'temas' | 'trata_ia'>,
  momento: MomentoCitilab,
): TramoCitilab {
  if (momento !== 'por-iniciar' && momento !== 'iniciado') {
    return null;
  }
  if (curso.trata_ia) {
    return 'para-ir-mas-alla';
  }
  return curso.temas.includes(TEMA_DIGITAL) ? 'para-empezar' : null;
}

function ordenPorCoste(curso: CursoCitilab): number {
  return curso.coste.gratuito === true ? 0 : 1;
}

function ordenPorInicio(a: string | null, b: string | null): number {
  if (a === null || b === null) {
    return Number(a === null) - Number(b === null);
  }
  return compararPorCodigo(a, b);
}

function porInicioYTitulo(a: CursoCitilab, b: CursoCitilab): number {
  return ordenPorInicio(a.inicio, b.inicio) || compararTexto(a.titulo, b.titulo, 'ca');
}

function ordenCitilab(a: CursoCitilab, b: CursoCitilab): number {
  return (
    ordenPorCoste(a) - ordenPorCoste(b) || ORDEN_MOMENTO[a.momento] - ORDEN_MOMENTO[b.momento] || porInicioYTitulo(a, b)
  );
}

function cursoCitilab(curso: CursoCitilabOficial, hoy: string): CursoCitilab {
  const momento = momentoCitilab(curso, hoy);
  return {
    id: curso.id,
    titulo: curso.titulo,
    enlace: curso.enlace,
    publico: curso.publico,
    modalidad: curso.modalidad,
    requisitos: curso.requisitos,
    horas: curso.horas,
    sesiones: curso.sesiones,
    inicio: curso.inicio,
    fin: curso.fin,
    horario: curso.horario,
    coste: curso.coste,
    lugar: curso.lugar,
    momento,
    tramo: tramoCitilab(curso, momento),
  };
}

export function citilabDelInforme(
  datos: DatosCitilab | undefined,
  hoy: string,
  { citilabDePago }: Pick<OfertaDeFormacion, 'citilabDePago'>,
): CitilabDelInforme | null {
  if (!datos) {
    return null;
  }
  const cursos = datos.cursos
    .filter((curso) => citilabDePago || curso.coste.gratuito === true)
    .map((curso) => cursoCitilab(curso, hoy))
    .sort(ordenCitilab);
  if (!cursos.length) {
    return null;
  }
  return {
    cursos,
    consultado: datos.copia,
    copiaAntigua: esCopiaAntigua(datos.copia, hoy),
    listado: datos.listado,
    fuente: datos.fuente,
  };
}

export { itinerarioCitilab } from '../../../compartido/utilidades/orden-de-convocatorias.ts';
