import type { Idioma } from './idioma.ts';
import type { Correspondencia, CorrespondenciasEures } from './tipos-eures.ts';

export type { Correspondencia } from './tipos-eures.ts';

export type MomentoCurso = 'por-iniciar' | 'iniciado' | 'sin-fecha';

export type DestinatariosCurso = 'en-busqueda-de-empleo' | 'personas-ocupadas';

export interface DatosFormacion {
  fuentes: { sepe: string; soc: string; eures: string };
  fecha_cursos: string;
  cobertura: Record<string, number>;
  ocupaciones: CorrespondenciasEures;
  especialidades: Record<string, EspecialidadSepeOficial>;
  cursos: CursoSocOficial[];
}

interface EspecialidadSepeOficial {
  nombre: string;
  nivel: string;
  horas: string;
  familia: string;
  modalidad: string;
  ocupaciones: string[];
  ficha: string;
}

interface CursoSocOficial {
  id: string;
  nombre: string;
  especialidades: string[];
  modalidad: string;
  municipio: string;
  inicio: string | null;
  fin: string | null;
  horas: string;
  estado: string;
  centro: string;
  enlace: string;
  destinatarios?: DestinatariosCurso | null;
}

export interface EdicionConsorciOficial {
  id: string;
  nombre: string;
  certificado: string | null;
  modulo: string | null;
  especialidad: string;
  modalidad: string;
  a_distancia: boolean;
  municipio: string;
  inicio: string;
  fin: string;
  horas: string;
  entidad: string | null;
  web: string | null;
  correo: string | null;
  telefono: string | null;
  contacto_oficial: string | null;
}

interface AccionPrevistaOficial {
  entidad: string;
  modalidad: string;
  horas: string;
}

export interface EntidadConsorciOficial {
  entidad: string | null;
  municipio: string;
  web: string | null;
  correo: string | null;
  telefono: string | null;
  contacto_oficial: string | null;
}

export interface DatosConsorci {
  fuente: string;
  fecha_copia: string;
  actualizado: string;
  buscador: string;
  ediciones: EdicionConsorciOficial[];
  previstas: Record<string, { nombre: string; acciones: AccionPrevistaOficial[] }>;
  entidades: Record<string, EntidadConsorciOficial>;
  programadas_sin_fecha: Record<string, number>;
}

export type ContactoEntidad = Pick<
  EntidadConsorciOficial,
  'entidad' | 'web' | 'correo' | 'telefono' | 'contacto_oficial'
>;

export interface ProgramasSepe {
  comprobado: string;
  candidatas: number;
  codigos: string[];
}

export interface EnlaceOculto {
  url: string;
  codigo_http: number | null;
  observado_el: string;
  url_final: string | null;
  id?: string;
}

export interface WebsComprobadas {
  comprobado: string;
  candidatas: number;
  ocultas: EnlaceOculto[];
}

export interface CursosComprobados {
  comprobado: string;
  candidatos: number;
  ocultos: EnlaceOculto[];
}

export interface EnlacesComprobados {
  version: 2;
  programas: ProgramasSepe;
  webs: WebsComprobadas;
  cursos: CursosComprobados;
}

export interface EnlacesComprobadosAnteriores {
  programas: ProgramasSepe;
  webs: { comprobado: string; candidatas: number; rotas: string[]; sin_respuesta: string[] };
  cursos: { comprobado: string; candidatos: number; fuera_de_la_oferta: string[] };
}

export interface ProgramaOficial {
  enlace: string;
  comprobado: string;
}

export interface EspecialidadRelacionada {
  codigo: string;
  nombre: string;
  nivel: string;
  horas: string;
  familia: string;
  modalidad: string;
  programa: ProgramaOficial | null;
  relacion: 'ocupacion' | 'incluye' | 'grupo' | 'variante' | 'sugerencia';
  ocupacionOficial?: string;
  parecido?: number | undefined;
  correspondencia: Correspondencia | null;
}

export interface CursoRelacionado {
  id: string;
  nombre: string;
  especialidad: string;
  modalidad: string;
  municipio: string;
  inicio: string | null;
  fin: string | null;
  horas: string;
  centro: string;
  enlace: string;
  sugerencia: boolean;
  momento: MomentoCurso;
  destinatarios: DestinatariosCurso | null;
  comprobado: string;
  inscripcion: 'sin-verificar';
  aDistancia: boolean;
  programa: ProgramaOficial | null;
}

export interface EdicionRelacionada extends Omit<CursoRelacionado, 'centro' | 'enlace' | 'inscripcion'> {
  contacto: ContactoEntidad;
  inscripcion: 'con-la-entidad';
}

export interface PrevistaRelacionada {
  especialidad: string;
  nombre: string;
  modalidad: string;
  horas: string;
  municipio: string;
  aDistancia: boolean;
  contacto: ContactoEntidad;
  programa: ProgramaOficial | null;
}

export interface EdicionesRelacionadas {
  ediciones: EdicionRelacionada[];
  previstas: PrevistaRelacionada[];
  fechaCopia: string;
  copiaAntigua: boolean;
  buscador: string;
}

export interface FormacionRelacionada {
  especialidades: EspecialidadRelacionada[];
  totalEspecialidades: number;
  cursos: CursoRelacionado[];
  fechaCursos: string;
  copiaAntigua: boolean;
  fuentes: string[];
  nivel?: 'grupo';
  consorci?: EdicionesRelacionadas;
}

export type EspecialidadTransversal = Pick<
  EspecialidadRelacionada,
  'codigo' | 'nombre' | 'nivel' | 'horas' | 'familia' | 'modalidad' | 'programa'
>;

export interface TramoTransversal {
  especialidades: EspecialidadTransversal[];
  cursos: CursoRelacionado[];
  ediciones: EdicionRelacionada[];
  previstas: PrevistaRelacionada[];
  programadasSinFecha: number;
}

export interface FormacionTransversal extends TramoTransversal {
  paraIrMasAlla: TramoTransversal | null;
  certificacion: CertificacionActic | null;
  fuenteConsorci: string | null;
  buscadorConsorci: string | null;
}

export type NivelActic = 'basico' | 'medio' | 'avanzado';

interface NivelActicOficial extends Record<Idioma, string> {
  nivel: number;
  clave: NivelActic;
  minutos: number;
}

export interface DatosActic {
  enlace: string;
  fuentes: { actic: string };
  niveles: NivelActicOficial[];
  areas: { area: number }[];
  prueba: { exencion: string[] };
  modelo: { vigente_desde: string };
}

export interface CertificacionDelTramo {
  niveles: NivelActicOficial[];
  minutos: number;
}

export interface CertificacionActic {
  paraEmpezar: CertificacionDelTramo;
  paraIrMasAlla: CertificacionDelTramo;
  enlace: string;
  vigenteDesde: string;
  areas: number;
  exencionDesempleo: boolean;
  fuente: string;
}
