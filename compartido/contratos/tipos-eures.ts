export type Correspondencia = 'exacta' | 'cercana' | 'amplia' | 'estrecha';

export type CorrespondenciasEures = Record<string, [codigo: string, relacion: Correspondencia, etiqueta: string][]>;

export interface DatosEures {
  fuente: string;
  ocupaciones: CorrespondenciasEures;
}
