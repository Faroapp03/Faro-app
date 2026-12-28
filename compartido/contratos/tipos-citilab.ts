export interface FranjaCitilab {
  dias: number[];
  desde: string;
  hasta: string;
  a_distancia: boolean;
}

interface CosteCitilab {
  gratuito: boolean | null;
  precio_eur: number | null;
  carnet_citilaber: boolean;
  descuento_paro_pct: number | null;
}

interface LugarCitilab {
  nombre: string;
  direccion: string;
  municipio: string;
  codigo_postal: string;
}

export interface CursoCitilabOficial {
  id: number;
  titulo: string;
  enlace: string;
  modificado: string;
  publico: string[];
  temas: string[];
  trata_ia: boolean;
  modalidad: 'presencial' | 'en-linea' | null;
  requisitos: 'ninguno' | 'prueba' | 'otros' | null;
  horas: number | null;
  sesiones: number | null;
  inicio: string | null;
  fin: string | null;
  horario: FranjaCitilab[] | null;
  periodico: boolean;
  coste: CosteCitilab;
  lugar: LugarCitilab | null;
}

export interface DatosCitilab {
  fuente: string;
  copia: string;
  listado: string;
  cursos: CursoCitilabOficial[];
}

export type MomentoCitilab = 'por-iniciar' | 'iniciado' | 'periodico' | 'consultar';

export type TramoCitilab = 'para-empezar' | 'para-ir-mas-alla' | null;

export interface CursoCitilab extends Omit<CursoCitilabOficial, 'modificado' | 'temas' | 'trata_ia' | 'periodico'> {
  momento: MomentoCitilab;
  tramo: TramoCitilab;
}

export interface CitilabDelInforme {
  cursos: CursoCitilab[];
  consultado: string;
  copiaAntigua: boolean;
  listado: string;
  fuente: string;
}
