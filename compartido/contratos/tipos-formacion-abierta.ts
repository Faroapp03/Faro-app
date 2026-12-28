import type { Idioma } from './idioma.ts';
import type { CibernariumDelInforme } from './tipos-barcelona-activa.ts';

export type NivelAbierto = 'iniciacion' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

type TitularAbierto = 'publico' | 'no-publico';

type TemaAbierto = 'digital' | 'ia';

interface CertificadoAbierto {
  emisor: string;
  precio_eur: number;
  ects: number | null;
}

export interface FichaAbiertaOficial {
  id: string;
  titulo: string;
  entidad: string;
  titular: TitularAbierto;
  enlace: string;
  idioma: Idioma;
  traduccion_automatica: boolean;
  tema: TemaAbierto;
  area_digcomp: number | null;
  nivel: NivelAbierto;
  horas: number | null;
  a_tu_ritmo: boolean;
  inicio: string;
  fin: string | null;
  dirigido_a: string | null;
  certificado: CertificadoAbierto | null;
  comprobado: string;
}

export interface DatosFormacionAbierta {
  fuente: string;
  criterio: string;
  revision: string;
  fichas: FichaAbiertaOficial[];
}

export interface CursoAbierto {
  id: string;
  titulo: string;
  entidad: string;
  titular: TitularAbierto;
  enlace: string;
  idioma: Idioma;
  traduccionAutomatica: boolean;
  tema: TemaAbierto;
  nivel: NivelAbierto;
  horas: number | null;
  aTuRitmo: boolean;
  fin: string | null;
  dirigidoA: string | null;
  certificado: CertificadoAbierto | null;
  comprobado: string;
}

export interface FormacionAbierta {
  publica: CursoAbierto[];
  noPublica: CursoAbierto[];
  fuente: string;
  criterio: string;
  cibernarium?: CibernariumDelInforme;
}
