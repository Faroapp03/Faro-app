export type PreguntaComparada = 'quien' | 'estudios' | 'contrato' | 'crece';

export type DatoComparado =
  | 'mujeres'
  | 'menores30'
  | 'mayores55'
  | 'obligatoria'
  | 'bachillerato'
  | 'fpGradoMedio'
  | 'fpGradoSuperior'
  | 'universitarios'
  | 'indefinido'
  | 'cuentaPropia'
  | 'indefinidosFirmados'
  | 'ocupadosCrece'
  | 'contratadasCrece';

export type CuandoDelDato = { anio: string } | { desde: string; hasta: string } | { periodo: string };

export interface FilaComparada {
  dato: DatoComparado;
  cuando: CuandoDelDato;
  grupo: number;
  conjunto: number;
  otroGrupo?: string;
}

export interface BloqueComparado {
  pregunta: PreguntaComparada;
  filas: FilaComparada[];
}

export interface FrenteAlConjunto {
  cno11: string;
  grupo: string;
  amplio: boolean;
  bloques: BloqueComparado[];
}

export interface IndicadoresObservatori {
  contratos: number;
  personas_contratadas: number;
  contratos_por_persona: number | null;
  pct_parcial: number | null;
  duracion_media_temporales_dias: number | null;
  demandantes_no_ocupados_12m: number | null;
  demandantes_no_ocupados_media: number | null;
  contratadas_por_demandante: number | null;
}

export interface Demandantes {
  enLos12Meses: number;
  mediaMensual: number;
  contratadasPorDemandante: number | null;
}

export interface ContratosFirmados {
  contratos: number;
  personas: number;
  porPersona: number | null;
  porPersonaConjunto: number | null;
  pctParcial: number | null;
  pctParcialConjunto: number | null;
  diasTemporales: number | null;
  diasTemporalesConjunto: number | null;
}

export type TramoDeAntiguedad = 'menosDe1' | 'de1a3' | 'de4a10' | 'de11a20' | 'de21a29' | 'de30oMas';

interface TramoConSalario {
  tramo: TramoDeAntiguedad;
  euros: number;
}

export interface SalarioPorAntiguedad {
  anio: number;
  granGrupo: string;
  titulo: string;
  tramos: TramoConSalario[];
}

export interface InformacionAdicional {
  cno11: string | null;
  grupo: string | null;
  periodo: string | null;
  demandantes: Demandantes | null;
  contratos: ContratosFirmados | null;
  antiguedad: SalarioPorAntiguedad | null;
}
