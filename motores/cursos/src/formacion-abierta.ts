import type {
  CursoAbierto,
  DatosFormacionAbierta,
  FichaAbiertaOficial,
  FormacionAbierta,
  NivelAbierto,
} from '../../../compartido/contratos/tipos-formacion-abierta.ts';
import { compararTexto } from '../../../src/comun/orden-alfabetico.ts';
import { cibernariumDelInforme, type DatosBarcelonaActiva } from './barcelona-activa.ts';
import type { ModoFormacionAbierta } from './oferta-de-formacion.ts';
import { diasEntreFechas } from './vigencia-cursos.ts';

const ESCALON: Readonly<Record<NivelAbierto, number>> = { iniciacion: 0, A1: 0, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5 };

export function fichaVigente(ficha: Pick<FichaAbiertaOficial, 'comprobado' | 'fin'>, hoy: string): boolean {
  return !Number.isNaN(diasEntreFechas(ficha.comprobado, hoy)) && (ficha.fin === null || ficha.fin >= hoy);
}

function porHoras(a: number | null, b: number | null): number {
  if (a === null || b === null) {
    return Number(a === null) - Number(b === null);
  }
  return a - b;
}

export function ordenAbierto(a: CursoAbierto, b: CursoAbierto): number {
  return ESCALON[a.nivel] - ESCALON[b.nivel] || porHoras(a.horas, b.horas) || compararTexto(a.titulo, b.titulo, 'es');
}

function cursoAbierto(ficha: FichaAbiertaOficial): CursoAbierto {
  return {
    id: ficha.id,
    titulo: ficha.titulo,
    entidad: ficha.entidad,
    titular: ficha.titular,
    enlace: ficha.enlace,
    idioma: ficha.idioma,
    traduccionAutomatica: ficha.traduccion_automatica,
    tema: ficha.tema,
    nivel: ficha.nivel,
    horas: ficha.horas,
    aTuRitmo: ficha.a_tu_ritmo,
    fin: ficha.fin,
    dirigidoA: ficha.dirigido_a,
    certificado: ficha.certificado,
    comprobado: ficha.comprobado,
  };
}

export function formacionAbiertaDelInforme(
  formacionAbierta: () => DatosFormacionAbierta | undefined,
  modo: ModoFormacionAbierta,
  hoy: string,
  barcelonaActiva: () => DatosBarcelonaActiva | undefined = () => undefined,
): FormacionAbierta | null {
  if (modo === 'no') {
    return null;
  }
  const datos = formacionAbierta();
  if (!datos) {
    return null;
  }
  const admitidas = datos.fichas.filter(
    (ficha) => (modo === 'gratis' || ficha.titular === 'publico') && fichaVigente(ficha, hoy),
  );
  const cursos = admitidas.map(cursoAbierto).sort(ordenAbierto);
  const cibernarium = cibernariumDelInforme(barcelonaActiva(), hoy);
  if (!cursos.length && !cibernarium) {
    return null;
  }
  return {
    publica: cursos.filter((curso) => curso.titular === 'publico'),
    noPublica: cursos.filter((curso) => curso.titular === 'no-publico'),
    fuente: datos.fuente,
    criterio: datos.criterio,
    ...(cibernarium ? { cibernarium } : {}),
  };
}
