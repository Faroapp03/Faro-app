export interface OcupadosDelAnio {
  ocupados: number;
  pct_mujeres: number | null;
}

export type OcupadosPorAnio = Record<string, OcupadosDelAnio>;

interface TerritorioOcupados {
  nombre: string;
  tipo: 'comarca' | 'municipio';
  comarca: string | null;
  cno2: Record<string, OcupadosPorAnio>;
}

export interface DatosOcupados {
  fuentes: { idescat: string };
  anios: string[];
  fecha_de_referencia: string;
  comparable_desde: string;
  min_personas: number;
  cataluna_cno3: Record<string, OcupadosPorAnio>;
  cataluna_cno2: Record<string, OcupadosPorAnio>;
  territorios: Record<string, TerritorioOcupados>;
}

interface EstudiosCenso {
  hasta_secundaria_obligatoria: number;
  bachillerato: number;
  fp_grado_medio: number;
  postsecundaria_no_superior: number;
  fp_grado_superior: number;
  universitarios: number;
}

interface SituacionCenso {
  indefinido: number;
  temporal: number;
  cuenta_propia: number;
  otra: number;
}

export interface PerfilCenso {
  personas: number;
  estudios: EstudiosCenso;
  situacion: SituacionCenso;
}

export interface DatosCenso {
  fuentes: { censo: string };
  fecha_de_referencia: string;
  min_personas_perfil: number;
  perfil_cno3: Record<string, PerfilCenso>;
  perfil_cno2: Record<string, PerfilCenso>;
  perfil_cataluna: PerfilCenso;
  ocupados_cataluna: { ocupados: number; pct_mujeres: number; pct_menores_30: number; pct_55_o_mas: number };
}

export interface UsoEnLaEncuesta {
  pct: number;
  ic95: [number, number];
  muestra: number;
}

export type ClaseDeOcupacion = 'manual' | 'no_manual';

interface MotivosDeNoUso {
  fuente: string;
  tabla: string;
  url: string;
  sha256: string;
  consultado: string;
  anio: string;
  base: string;
  no_sabia_como_utilizarlas: Record<ClaseDeOcupacion, number>;
}

export interface DatosTich {
  fuentes: { tich: string };
  anio: string;
  anios_medidos?: string[];
  edicion_nueva?: EdicionNuevaDeLaTich;
  min_muestra: number;
  espana_isco2: Record<string, UsoEnLaEncuesta>;
  espana_isco1: Record<string, UsoEnLaEncuesta>;
  espana_bloques: Record<string, UsoEnLaEncuesta>;
  cataluna_isco1?: Record<string, UsoEnLaEncuesta>;
  bloque_por_isco2: Record<string, string>;
  grandes_grupos_enteros: string[];
  motivos_no_uso: MotivosDeNoUso;
  clase_por_isco2: Record<string, ClaseDeOcupacion>;
  grupos_sin_clase?: string[];
}

export interface EdicionNuevaDeLaTich {
  estado: 'publicada-sin-microdatos' | 'pendiente-de-incorporar';
  anio: string;
  observado_utc: string;
  sha256_catalogo: string;
}

interface SalariosDeUnGranGrupo {
  estudios: Record<string, number>;
  total: number;
  antiguedad?: Record<string, number>;
}

export interface DatosSalarios {
  fuentes: { salarios: string };
  anio: number;
  grandes_grupos: Record<string, SalariosDeUnGranGrupo>;
}

export interface VariacionOcupados {
  desde: string;
  hasta: string;
  pct: number;
  conjunto: number;
}

export interface OcupadosEnLaZona {
  comarca: string;
  cno11: string;
  grupo: string;
  amplio: boolean;
  personas: number;
  anio: string;
}

interface EstudiosDelGrupo {
  obligatoria: number;
  bachillerato: number;
  fpGradoMedio: number;
  fpGradoSuperior: number;
  universitarios: number;
}

export interface PerfilDelGrupo {
  cno11: string;
  grupo: string;
  amplio: boolean;
  estudios: EstudiosDelGrupo;
  situacion: { indefinido: number; temporal: number; cuentaPropia: number };
}

export type EscalonDeEstudios = 'obligatoria' | 'secundaria' | 'fpSuperior' | 'grado';

export interface SalarioPorEstudios {
  anio: number;
  granGrupo: string;
  titulo: string;
  escalones: { escalon: EscalonDeEstudios; euros: number }[];
}

export type AlcanceDelUso = 'grupo' | 'gran-grupo' | 'conjunto';

export interface UsoDeclaradoDeLaIa {
  anio: string;
  codigo: string;
  grupo: string;
  alcance: AlcanceDelUso;
  pct: number;
  intervalo: [number, number];
  noSabianComo: { clase: ClaseDeOcupacion; pct: number; anio: string } | null;
}
