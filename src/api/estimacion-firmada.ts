import { normalizar } from '../comun/texto.ts';
import type { OcupacionConfirmada } from '../dominio/ocupacion-confirmada.ts';
import type { TareaEntrada } from '../dominio/tipos-entrada.ts';
import { MAX_TAREA } from '../seguridad/limites.ts';
import { limpiarDatosPersonales } from '../seguridad/privacidad.ts';

const VERSION_FIRMA = 4;

export type EstimacionEntrada = NonNullable<TareaEntrada['estimacion']>;

export type AmbitoFirmado = { ocupacionEsco: string; grupoIsco08: null } | { ocupacionEsco: null; grupoIsco08: string };

export type ContenidoFirmado = { v: typeof VERSION_FIRMA } & AmbitoFirmado & {
    tarea: string;
    valor: number;
    margen: [number, number];
    origen: EstimacionEntrada['origen'];
    referencias: NonNullable<EstimacionEntrada['referencias']>;
    incierta: boolean;
    referenciaCercana: string | null;
    iaPodria: string | null;
    loTuyo: string | null;
  };

export function ambitoDe(ocupacion: Pick<OcupacionConfirmada, 'esco' | 'isco08'>): AmbitoFirmado {
  return ocupacion.esco === null
    ? { ocupacionEsco: null, grupoIsco08: ocupacion.isco08 }
    : { ocupacionEsco: ocupacion.esco, grupoIsco08: null };
}

export function contenidoFirmado(
  ambito: AmbitoFirmado,
  tarea: string,
  estimacion: EstimacionEntrada,
): ContenidoFirmado {
  return {
    v: VERSION_FIRMA,
    ...ambito,
    tarea: normalizar(limpiarDatosPersonales(tarea.slice(0, MAX_TAREA)).texto),
    valor: estimacion.valor,
    margen: estimacion.margen,
    origen: estimacion.origen,
    referencias: estimacion.referencias ?? 'ocupacion',
    incierta: estimacion.incierta ?? false,
    referenciaCercana: estimacion.referenciaCercana ?? null,
    iaPodria: estimacion.iaPodria ?? null,
    loTuyo: estimacion.loTuyo ?? null,
  };
}
