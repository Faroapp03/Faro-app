import type { DatosBarcelonaActiva } from '../../compartido/contratos/tipos-barcelona-activa.ts';
import type { DatosCitilab } from '../../compartido/contratos/tipos-citilab.ts';
import type { DatosComarcas, DatosTemarios } from '../../compartido/contratos/tipos-comarcas-y-temarios.ts';
import type { DatosEures } from '../../compartido/contratos/tipos-eures.ts';
import type {
  DatosActic,
  DatosConsorci,
  DatosFormacion,
  EnlacesComprobados,
  EnlacesComprobadosAnteriores,
} from '../../compartido/contratos/tipos-formacion.ts';
import type { DatosFormacionAbierta } from '../../compartido/contratos/tipos-formacion-abierta.ts';
import type { DatosFundae } from '../../compartido/contratos/tipos-fundae.ts';
import type { VectoresGuardados } from '../comun/vectores.ts';
import type { DatosAcreditacion, DatosCertificadosSepe2016, DatosPerfilesSepe } from './tipos-acreditacion.ts';
import type { DatosCenso, DatosOcupados, DatosSalarios, DatosTich } from './tipos-contexto.ts';
import type { DatosEmpresas, DatosSectores } from './tipos-contexto-empresarial.ts';
import type { DatosMercado } from './tipos-mercado.ts';
import type { DatosMetodos } from './tipos-metodos.ts';
import type { DatosNecesidades } from './tipos-necesidades.ts';
import type { DatosObservatori } from './tipos-provincias.ts';

export type PoliticaReferencias = 'ocupacion' | 'ampliada' | 'oit';

export interface Referencia {
  id: string;
  texto: string;
  nota: number;
  grupo?: 'parecida' | 'extremo';
}

export interface DatosEsco {
  competencias: [uri: string, titulo: string, tipo: string][];
  ocupaciones: Record<
    string,
    {
      uri: string;
      titulo: string;
      isco08: string;
      alternativos?: string[] | undefined;
      descripcion?: string | undefined;
      competencias: Iterable<[indice: number, relacion: 'e' | 'o']>;
    }
  >;
}

export interface DatosOit {
  fuente: { cita: string; aviso_adaptacion: string };
  ocupaciones: Record<
    string,
    {
      titulo_en: string;
      media: number | null;
      sd: number | null;
      gradiente: string | null;
    }
  >;
  tareas: Record<
    string,
    {
      isco08: string;
      indice: number;
      texto_en: string;
      nota: number | null;
      margen: [number, number] | null;
      metodo: string | null;
    }
  >;
}

interface DatosClasificaciones {
  cno11: Record<string, { titulo: string; nivel: string; padre: string }>;
  isco08_es: Record<string, string>;
  isco08_a_cno11: Record<string, { cno11: string; tipo: string }[]>;
}

export interface DatosCambra {
  fuente: string;
  escala?: { cortes: number[] };
  ocupaciones_cno3?: Record<string, { nivel: number }>;
  genero: { mujeres_exposicion_media_o_alta: number; hombres_exposicion_media_o_alta: number; pagina_impresa: number };
}

export interface CensoGrupo {
  ocupados: number;
  pct_mujeres: number | null;
  pct_menores_30: number | null;
  pct_55_o_mas: number | null;
}

export interface DatosCataluna {
  fuentes: { censo: string; observatori: string };
  periodo_contratacion: string;
  min_variacion: number;
  variacion_conjunto_ocupaciones: number;
  ocupados_cno3: Record<string, CensoGrupo>;
  ocupados_cno2: Record<string, CensoGrupo>;
  contratacion_cno4: Record<
    string,
    {
      personas_contratadas: number | null;
      personas_contratadas_anterior: number | null;
      variacion_pct: number | null;
      pct_indefinidos: number | null;
      pct_mujeres_contratos: number | null;
    }
  >;
}

export type EstadoTexto = 'redacción manual' | 'redactado con IA' | 'traducido con IA';

export interface DatosTextos {
  tareas: Record<
    string,
    {
      corto: string;
      texto_es: string;
      ia_podria?: string | undefined;
      lo_tuyo?: string | undefined;
      estado?: EstadoTexto | undefined;
    }
  >;
  competencias_por_ocupacion: Record<string, Record<string, string[]>>;
  aviso_traduccion: string;
}

export interface DatosCatalan {
  idioma: 'ca';
  marca: string;
  estado: string;
  aviso_traduccion: string;
  tareas: Record<
    string,
    {
      corto?: string | undefined;
      texto?: string | undefined;
      ia_podria?: string | undefined;
      lo_tuyo?: string | undefined;
    }
  >;
  grupos: Record<string, string>;
  ocupaciones: Record<string, string>;
  grupos_cno11: Record<string, string>;
  fuente_grupos: { cita: string; licencia: string; consultado: string };
}

export interface Datos {
  empresas?: DatosEmpresas;
  sectores?: DatosSectores;
  esco: DatosEsco;
  oit: DatosOit;
  clasificaciones: DatosClasificaciones;
  cambra: DatosCambra;
  textos: DatosTextos;
  vectores?: VectoresGuardados;
  eures?: DatosEures;
  formacion?: DatosFormacion;
  consorci?: DatosConsorci;
  enlaces?: EnlacesComprobados | EnlacesComprobadosAnteriores;
  citilab?: DatosCitilab;
  formacionAbierta?: DatosFormacionAbierta;
  barcelonaActiva?: DatosBarcelonaActiva;
  fundae?: DatosFundae;
  comarcas?: DatosComarcas;
  temarios?: DatosTemarios;
  vectoresFormacion?: { especialidades: VectoresGuardados; ocupaciones: VectoresGuardados };
  cataluna?: DatosCataluna;
  ocupados?: DatosOcupados;
  censo?: DatosCenso;
  tich?: DatosTich;
  salarios?: DatosSalarios;
  observatori?: DatosObservatori;
  mercado?: DatosMercado;
  metodos?: DatosMetodos;
  catalan?: DatosCatalan;
  acreditacion?: DatosAcreditacion;
  perfilesSepe?: DatosPerfilesSepe;
  certificadosSepe2016?: DatosCertificadosSepe2016;
  necesidades?: DatosNecesidades;
  actic?: DatosActic;
}
