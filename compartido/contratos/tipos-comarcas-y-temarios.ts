export interface DatosComarcas {
  formato: number;
  fuente: string;
  url: string;
  consultado: string;
  cita: string;
  licencia: string;
  comarcas: Record<string, string>;
  municipios: readonly (readonly [string, string, string])[];
  equivalencias?: readonly EquivalenciaDeMunicipio[];
}

export interface EquivalenciaDeMunicipio {
  nombre: string;
  codigo: string;
  fuenteDelCurso?: string;
  motivo: string;
  fuente: string;
  idescat: string;
}

export interface TemarioOficial {
  objetivo: string | null;
  modulos: string[];
  modulosCompletos: boolean;
  idioma: 'es' | 'ca';
  fuente: { organismo: 'SEPE' | 'Consorci' | 'FUNDAE'; url: string };
  consultado: string;
}

export interface DatosTemarios {
  formato: number;
  consultado: string;
  fuentes: Record<string, { nombre: string; licencia: string }>;
  aviso: string;
  sinTemario: string[];
  temarios: Record<string, TemarioOficial>;
}
