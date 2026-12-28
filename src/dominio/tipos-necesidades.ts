export interface CompetenciaPedida {
  competencia: string;
  porcentaje: number | null;
  destrezas?: { destreza: string; porcentaje: number | null }[];
}

export type BloqueDeLaFicha = 'tecnicas' | 'digitales' | 'personales' | 'idiomas';

export interface FichaSepe {
  ocupacion: string;
  anio: number;
  url: string;
  competencias: Partial<Record<BloqueDeLaFicha, CompetenciaPedida[]>>;
  competencias_ia: string[];
}

export interface DatosNecesidades {
  fuente: string;
  cita: string;
  consulta: string;
  todo_a_cero: string[];
  ocupaciones: Record<string, FichaSepe>;
}

export interface NecesidadesDeLaOcupacion extends FichaSepe {
  cno11: string;
  conCifras: boolean;
}
