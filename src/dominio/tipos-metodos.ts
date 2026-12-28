export type Tercio = 'alto' | 'medio' | 'bajo';

export interface ConsensoDeUnaOcupacion {
  tercio_oit: Tercio;
  coinciden: number;
  con_dato: number;
}

export interface MetodoDeExposicion {
  nombre: string;
  autor: string;
  anio: number;
  url: string;
  licencia: string;
  cita: string;
}

export interface DatosMetodos {
  fecha: string;
  metodos: Record<string, MetodoDeExposicion>;
  criterio: string;
  ocupaciones: Record<string, ConsensoDeUnaOcupacion>;
}
