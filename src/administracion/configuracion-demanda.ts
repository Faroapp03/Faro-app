import type { VariablesDelEntorno } from '../comun/entorno.ts';
import { leerActoresDemanda, sonActoresDemanda } from './oidc-demanda.ts';

export const ACCIONES_DEMANDA = Object.freeze(['actualizar-datos', 'comprobar-vencidas', 'actualizar-cursos'] as const);
export type AccionDemanda = (typeof ACCIONES_DEMANDA)[number];

const DIAS_MES_MAX = 31;
const MINUTOS_DIA = 1_440;
const DIAS_SEMANA = 7;
const MINUTOS_CUARTO_DE_HORA = 15;
const MAX_DIA = MINUTOS_DIA / MINUTOS_CUARTO_DE_HORA;
export const TECHOS_DEMANDA = Object.freeze({
  separacionMinimaMin: 1,
  separacionMaximaMin: DIAS_SEMANA * MINUTOS_DIA,
  maxDia: MAX_DIA,
  maxMesPorAccion: MAX_DIA * DIAS_MES_MAX,
  presupuestoMinMes: 50_000,
  reservaProgramadaMin: MINUTOS_DIA,
});

export interface ConfiguracionDemanda {
  readonly version: 1;
  readonly actores: readonly string[];
  readonly separacionMin: number;
  readonly maxDia: number;
  readonly maxMes: Readonly<Record<AccionDemanda, number>>;
  readonly presupuestoMinMes: number | null;
  readonly reservaProgramadaMin: number;
}
export type LecturaConfiguracionDemanda =
  | { readonly estado: 'abierta'; readonly configuracion: ConfiguracionDemanda }
  | { readonly estado: 'cerrada'; readonly motivo: 'ausente' | 'deshabilitada' | 'invalida' };

const MAX_CONFIGURACION_BYTES = 1_024;
const CLAVES = 'actores,habilitada,maxDia,maxMes,presupuestoMinMes,reservaProgramadaMin,separacionMin,version';
const CLAVES_MES = [...ACCIONES_DEMANDA].sort().join(',');
const INVALIDA: LecturaConfiguracionDemanda = Object.freeze({ estado: 'cerrada', motivo: 'invalida' });

class ConfiguracionDemandaNoValida extends Error {}

function objetoPlano(entrada: unknown, claves: string): Record<string, unknown> {
  if (
    entrada === null ||
    typeof entrada !== 'object' ||
    Array.isArray(entrada) ||
    Object.keys(entrada).sort().join(',') !== claves
  ) {
    throw new ConfiguracionDemandaNoValida();
  }
  return entrada as Record<string, unknown>;
}
function entero(entrada: unknown, minimo: number, maximo: number): number {
  if (typeof entrada !== 'number' || !Number.isSafeInteger(entrada) || entrada < minimo || entrada > maximo) {
    throw new ConfiguracionDemandaNoValida();
  }
  return entrada;
}
function leerMaxMes(entrada: unknown): Readonly<Record<AccionDemanda, number>> {
  const o = objetoPlano(entrada, CLAVES_MES);
  const valor = (accion: AccionDemanda) => entero(o[accion], 0, TECHOS_DEMANDA.maxMesPorAccion);
  return Object.freeze({
    'actualizar-datos': valor('actualizar-datos'),
    'comprobar-vencidas': valor('comprobar-vencidas'),
    'actualizar-cursos': valor('actualizar-cursos'),
  });
}
function leerConfiguracion(o: Record<string, unknown>): ConfiguracionDemanda {
  if (!sonActoresDemanda(o.actores)) {
    throw new ConfiguracionDemandaNoValida();
  }
  return Object.freeze({
    version: 1,
    actores: leerActoresDemanda(o.actores),
    separacionMin: entero(o.separacionMin, TECHOS_DEMANDA.separacionMinimaMin, TECHOS_DEMANDA.separacionMaximaMin),
    maxDia: entero(o.maxDia, 1, TECHOS_DEMANDA.maxDia),
    maxMes: leerMaxMes(o.maxMes),
    presupuestoMinMes: entero(o.presupuestoMinMes, 1, TECHOS_DEMANDA.presupuestoMinMes),
    reservaProgramadaMin: entero(o.reservaProgramadaMin, 1, TECHOS_DEMANDA.reservaProgramadaMin),
  });
}

export function leerConfiguracionDemanda(texto: string | undefined): LecturaConfiguracionDemanda {
  if (texto === undefined) {
    return Object.freeze({ estado: 'cerrada', motivo: 'ausente' });
  }
  if (typeof texto !== 'string' || new TextEncoder().encode(texto).byteLength > MAX_CONFIGURACION_BYTES) {
    return INVALIDA;
  }
  let entrada: unknown;
  try {
    entrada = JSON.parse(texto);
  } catch {
    return INVALIDA;
  }
  try {
    const o = objetoPlano(entrada, CLAVES);
    if (o.version !== 1 || typeof o.habilitada !== 'boolean') {
      return INVALIDA;
    }
    const configuracion = leerConfiguracion(o);
    return o.habilitada
      ? Object.freeze({ estado: 'abierta', configuracion })
      : Object.freeze({ estado: 'cerrada', motivo: 'deshabilitada' });
  } catch (error) {
    if (error instanceof ConfiguracionDemandaNoValida) {
      return INVALIDA;
    }
    throw error;
  }
}
export function configuracionDemandaDelEntorno(variables: VariablesDelEntorno): LecturaConfiguracionDemanda {
  return leerConfiguracionDemanda(variables.FARO_ACTUALIZACION_DEMANDA);
}
