import type { IndicadoresObservatori } from './tipos-frente-al-conjunto.ts';

export type Provincia = 'Barcelona' | 'Girona' | 'Lleida' | 'Tarragona';

export interface DatosObservatori {
  fuentes: { observatori: string };
  periodo: string;
  min_base: number;
  mensual?: { meses: string[]; cno4: Record<string, { contratos: (number | null)[] }> };
  contrato_indefinido: { contratos_firmados: { periodo: { es: string; ca: string } } };
  cataluna: {
    total: IndicadoresObservatori & { pct_indefinidos: number; variacion_personas_contratadas: number | null };
    cno4: Record<string, IndicadoresObservatori & { pct_indefinidos: number | null }>;
  };
  provincias: {
    medida: string;
    cita: string;
    comarcas_partidas: string[];
    cno4: Record<string, Record<Provincia, number>>;
  };
}

export interface ContratosEnLaProvincia {
  provincia: Provincia;
  contratos: number;
  deCada100: number;
}

export interface ProvinciasDeLaOcupacion {
  cno11: string;
  grupo: string;
  periodo: string;
  total: number;
  provincias: ContratosEnLaProvincia[];
}
