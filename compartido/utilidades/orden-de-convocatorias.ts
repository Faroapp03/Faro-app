type MomentoDeLaConvocatoria = 'por-iniciar' | 'iniciado' | 'sin-fecha';

const ORDEN_MOMENTO: Readonly<Record<MomentoDeLaConvocatoria, number>> = {
  'por-iniciar': 0,
  iniciado: 1,
  'sin-fecha': 2,
};

const ALFABETICO = Object.freeze({ es: new Intl.Collator('es'), ca: new Intl.Collator('ca') });

function porCodigo(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}

function ordenPorInicio(a: string | null, b: string | null): number {
  if (a === null || b === null) {
    return Number(a === null) - Number(b === null);
  }
  return porCodigo(a, b);
}

export interface ClavesDeOrden {
  momento: MomentoDeLaConvocatoria;
  inicio: string | null;
  nombre: string;
}

export function ordenDeConvocatorias(a: ClavesDeOrden, b: ClavesDeOrden): number {
  return (
    ORDEN_MOMENTO[a.momento] - ORDEN_MOMENTO[b.momento] ||
    ordenPorInicio(a.inicio, b.inicio) ||
    ALFABETICO.es.compare(a.nombre, b.nombre)
  );
}

export interface CursoDelItinerario {
  tramo: 'para-empezar' | 'para-ir-mas-alla' | null;
  requisitos: 'ninguno' | 'prueba' | 'otros' | null;
  inicio: string | null;
  titulo: string;
}

const ORDEN_REQUISITOS: Readonly<Record<NonNullable<CursoDelItinerario['requisitos']> | 'sin-dato', number>> = {
  ninguno: 0,
  prueba: 1,
  otros: 1,
  'sin-dato': 1,
};

function ordenDelItinerario(a: CursoDelItinerario, b: CursoDelItinerario): number {
  return (
    ORDEN_REQUISITOS[a.requisitos ?? 'sin-dato'] - ORDEN_REQUISITOS[b.requisitos ?? 'sin-dato'] ||
    ordenPorInicio(a.inicio, b.inicio) ||
    ALFABETICO.ca.compare(a.titulo, b.titulo)
  );
}

export function itinerarioCitilab<Curso extends CursoDelItinerario>(
  citilab: { readonly cursos: readonly Curso[] } | null,
  tramo: NonNullable<CursoDelItinerario['tramo']>,
): Curso[] {
  return (citilab?.cursos ?? []).filter((curso) => curso.tramo === tramo).sort(ordenDelItinerario);
}
