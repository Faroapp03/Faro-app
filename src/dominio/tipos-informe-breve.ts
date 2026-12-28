import type { ContextoSectorial, DatosEmpresas } from './tipos-contexto-empresarial.ts';
import type { Tiempo } from './tipos-entrada.ts';
import type { Franja } from './tipos-informe.ts';
import type { Tercio } from './tipos-metodos.ts';

export const VERSION_INFORME_BREVE = 2;

export type Direccion = 'sube' | 'baja' | 'estable' | 'sin-dato';

export type Confianza = 'alta' | 'media' | 'baja';

export type OrigenDeLaNota = 'oit' | 'faro';

export interface TareaBreve {
  nombre: string;
  tiempo: Tiempo;
  valor: number | null;
  franja: Franja | null;
  origen: OrigenDeLaNota | null;
  incierta: boolean;
}

export interface ExposicionBreve {
  valor: number;
  minimo: number;
  maximo: number;
  nivel: Franja;
  confianza: Confianza;
  motivo: 'modelos' | 'margen-ancho' | 'tareas-sin-nota' | 'metodos';
  metodos: { coinciden: number; total: number; tercio: Tercio } | null;
  conNota: number;
  sinNota: number;
  estimadasPorFaro: number;
}

export interface UsoBreve {
  deCada100: number;
  intervalo: [number, number];
  anio: string;
  aniosMedidos: string[];
  ambito: 'cataluna' | 'espana';
  granGrupo: string | null;
  grupo: string | null;
  confianza: Confianza;
}

export interface CapacidadBreve {
  deCada100: number;
  horasPersona: number;
  anio: number;
  confianza: Confianza;
}

export interface ContratacionBreve {
  gruposCno: string[];
  personas: number;
  variacion: number | null;
  direccion: Direccion;
  hasta: string | null;
}

export interface ComparacionContratacionDemandaBreve {
  gruposCno: string[];
  personasContratadas: number;
  personasDemandantes: number;
  contratadasPorDemandante: number;
  anteriorContratadasPorDemandante: number | null;
  variacion: number | null;
  direccion: Direccion;
  periodo: string;
}

export interface OfertasBreve {
  pct: number;
  pctAnterior: number | null;
  direccion: Direccion;
  nivel: 'ocupacion' | 'grupo';
  grupo: string | null;
  periodo: string;
}

export interface EmpleoBreve {
  personas: number;
  variacion: number | null;
  direccion: Direccion;
  anterior: number | null;
  fuente: 'epa' | 'censo';
  codigo: string;
  grupo: string | null;
  hasta: string;
}

export interface SalarioBreve {
  euros: number;
  variacion: number | null;
  direccion: Direccion;
  anio: number;
  anioAnterior: number;
  brecha: number | null;
  grupo: string;
}

export interface AnualBreve {
  periodo?: string;
  etiquetas: string[];
  valores: number[];
  publicado: boolean[];
}

export interface ComarcasBreve {
  primeras: { nombre: string; deCada100: number }[];
  resto: { comarcas: number; deCada100: number };
}

export interface FilaPerfil {
  dato: 'mujeres' | 'menores30' | 'mayores55' | 'universitarios';
  grupo: number;
  conjunto: number;
}

export interface PerfilBreve {
  filas: FilaPerfil[];
  grupo?: { cno: string; nombre: string };
  cuando: string[];
  relevo: { grupo: number; conjunto: number } | null;
}

export interface GrupoOdeeBreve {
  cno: string;
  nombre: string | null;
  nivel: number;
  niveles: number;
  gruposEnElNivel: number;
  gruposEstudiados: number;
  desde: number | null;
}

export interface ContratosMensualesBreve {
  meses: string[];
  valores: number[];
}

export interface TiposDeContratoBreve {
  indefinidos: number;
  diasTemporales: number | null;
  periodo: string;
}

export interface SenalBreve {
  clave: 'empresas' | 'personas' | 'ofertas-ia' | 'normas';
  proxima: string | null;
  publicada?: { anio: string; observada: string; conMicrodatos: boolean };
  publicadaSegunCalendario?: string;
}

export interface InformeBreve {
  version: typeof VERSION_INFORME_BREVE;
  idioma: 'es' | 'ca';
  fecha: string;
  ocupacion: {
    titulo: string;
    esco: string | null;
    isco08: string;
    cno4: string[];
    granGrupo: string | null;
  };
  exposicion: ExposicionBreve | null;
  grupoOdee?: GrupoOdeeBreve;
  uso: UsoBreve | null;
  capacidad: CapacidadBreve;
  tareas: TareaBreve[];
  menosExpuestas: TareaBreve[];
  mercado: {
    contratacion: ContratacionBreve | null;
    comparacionContratacionDemanda: ComparacionContratacionDemandaBreve | null;
    ofertas: OfertasBreve | null;
    empleo: EmpleoBreve | null;
    salario: SalarioBreve | null;
    anual: AnualBreve | null;
    mensual?: ContratosMensualesBreve;
    tiposDeContrato?: TiposDeContratoBreve;
    comarcas: ComarcasBreve | null;
    perfil: PerfilBreve | null;
  };
  empresas: DatosEmpresas | null;
  sectores: ContextoSectorial | null;
  senales: SenalBreve[];
  datosHasta: string | null;
}
