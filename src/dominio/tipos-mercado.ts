export interface EmpleoDeUnGranGrupo {
  nombre: string;
  personas: number;
  anterior: number | null;
  variacion_pct: number | null;
}

export interface SalarioDeUnGrupo {
  nombre: string;
  cno2: string[];
  total: number | null;
  anterior: number | null;
  mujeres: number | null;
  hombres: number | null;
  gran_variabilidad?: string[];
}

export interface ComarcasDeUnaOcupacion {
  total: number;
  con_contratos: number;
  todas?: [nombre: string, contratos: number][];
  primeras?: [nombre: string, contratos: number][];
}

export interface OfertasDeUnGrupo {
  puestos: number;
  anterior: number | null;
  puesto?: number | null;
}

export interface DatosOfertas {
  periodo: string;
  periodo_anterior: string;
  total: number;
  total_anterior: number;
  cno4?: Record<string, OfertasDeUnGrupo>;
  cno3?: Record<string, OfertasDeUnGrupo>;
  cno2?: Record<string, OfertasDeUnGrupo>;
  cno1?: Record<string, OfertasDeUnGrupo>;
}

export interface DatosMercado {
  fuentes: { epa: string; eaes: string; observatori: string; ofertas?: string | null };
  empleo?: {
    trimestres: string[];
    anteriores: string[];
    grandes_grupos: Record<string, EmpleoDeUnGranGrupo>;
  };
  salarios?: {
    anio: number;
    anio_anterior: number;
    grupos: Record<string, SalarioDeUnGrupo>;
    todas?: Omit<SalarioDeUnGrupo, 'nombre' | 'cno2'>;
  };
  contratacion?: { periodo: string; cno4: Record<string, { variacion_exacta: number | null }> };
  anual?: { etiquetas: string[]; publicado: boolean[]; cno4: Record<string, number[]> };
  comarcas?: { periodo: string; cno4: Record<string, ComarcasDeUnaOcupacion> };
  demandantes?: {
    periodo: string;
    medida: string;
    cno4: Record<string, { personas_12m: number; variacion_exacta: number | null; ratio: number | null }>;
  };
  ofertas?: DatosOfertas | null;
}
