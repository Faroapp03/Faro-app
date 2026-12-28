import type { Idioma } from '../comun/idioma.ts';

type TextoBilingue = Record<Idioma, string | null>;

export interface UnidadOficial {
  codigo: string;
  nombre: TextoBilingue;
  modulo: string | null;
  horas: number | null;
  actuales: { codigo: string; nombre: string }[];
}

type NivelCertificado = 1 | 2 | 3;

export interface CertificadoOficial {
  nombre: TextoBilingue;
  nivel: NivelCertificado;
  horas: number | null;
  familia: string;
  real_decreto: string;
  boe: string;
  unidades: UnidadOficial[];
  oferta_cataluna: 'si' | 'sin-comprobar';
}

type EnlacesAcreditacion = Record<
  'tramite' | 'expedicion' | 'agencia' | 'orientacion',
  Partial<Record<Idioma, string>> & { ca: string }
>;

export interface DatosAcreditacion {
  fuentes: { boe: string; ine: string; soc: string };
  fecha_boe: string;
  comprobado: string;
  horas_nivel_1: number | null;
  punto_de_informacion?: { telefono: string; url: string; comprobado: string };
  no_disponibles: string[];
  oferta_actualizada: string;
  enlaces: EnlacesAcreditacion;
  relaciones: {
    ocupaciones: Record<string, [codigo: string, relacion: RelacionAcreditacion][]>;
    grupos: Record<string, string[]>;
  };
  certificados: Record<string, CertificadoOficial>;
  memoria_fpcat?: EscalaDelServicio;
}

interface EscalaDelServicio {
  cita: string;
  url: string;
  pagina: number;
  periodo: string;
  personas_con_cualificacion_entera: number;
  solicitudes_pendientes: number;
  puntos_de_orientacion: number;
}

export interface DatosPerfilesSepe {
  fuente: string;
  cita: string;
  perfiles: [perfil: string, anio: number][];
  ocupaciones: Record<string, [codigo: string, perfil: number][]>;
}

export interface DatosCertificadosSepe2016 {
  fuente: string;
  cita: string;
  ocupaciones: Record<string, [codigo: string, unidades: string[]][]>;
}

export type RelacionAcreditacion = 'ocupacion' | 'grupo';

export type VarianteAcreditacion = 'por-ocupacion' | 'por-grupo' | 'sanidad' | 'solo-sepe' | 'sin-relacion';

export interface UnidadAcreditable {
  codigo: string;
  nombre: string | null;
  modulo: string | null;
  horas: number | null;
  equivalencia: string | null;
}

export interface CertificadoAcreditable {
  codigo: string;
  nombre: string;
  nivel: NivelCertificado;
  horas: number | null;
  relacion: RelacionAcreditacion;
  presentacion: string;
  etiqueta: string | null;
  realDecreto: string;
  enlaceBoe: string;
  unidades: UnidadAcreditable[];
  sePuedePedirAhora: boolean;
}

export interface PerfilDelSepe {
  nota: string;
  anio: number | null;
  certificados: CertificadoAcreditable[];
}

export interface CertificadosDelSepe {
  titulo: string;
  perfiles: PerfilDelSepe[];
}

export interface RequisitosAcreditacion {
  niveles: NivelCertificado[];
  titulo: string;
  lista: string[];
}

export interface EnlaceAcreditacion {
  texto: string;
  url: string;
}

export interface BloqueAcreditacion {
  variante: VarianteAcreditacion;
  titulo: string;
  introduccion: string;
  certificados: CertificadoAcreditable[];
  comprueba: string | null;
  requisitos: RequisitosAcreditacion[];
  horasNivel1: number | null;
  comoFunciona: string | null;
  dondeInformarse: string;
  escala?: string;
  expedicion: string | null;
  enlaces: EnlaceAcreditacion[];
  sepe: CertificadosDelSepe | null;
  fuente: string;
  comprobado: string;
  ofertaActualizada: string;
  comprobacionAntigua: boolean;
}
