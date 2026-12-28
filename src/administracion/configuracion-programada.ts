import type { VariablesDelEntorno } from '../comun/entorno.ts';
import { diaUtc } from '../comun/tiempo.ts';
import { CRON_LOCAL_MADRID } from './horario-madrid.ts';

export interface ConfiguracionProgramada {
  readonly version: 1 | 2;
  readonly zona?: 'Europe/Madrid';
  readonly habilitada: boolean;
  readonly cron: string;
  readonly pausaHasta?: string;
  readonly recuperarEl?: string;
}
const MAX_CONFIGURACION_BYTES = 1_024;
const CRON_DIARIO = /^(?:0|[1-9]|[1-5][0-9]) (?:0|[1-9]|1[0-9]|2[0-3]) \* \* \*$/;
const ERROR = 'Configuración de actualización programada no válida';

function leerDiaPausa(entrada: unknown): string {
  if (typeof entrada !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(entrada)) {
    throw new Error(ERROR);
  }
  const instante = Date.parse(`${entrada}T00:00:00Z`);
  if (!Number.isFinite(instante) || diaUtc(instante) !== entrada) {
    throw new Error(ERROR);
  }
  return entrada;
}
export function leerCronDiario(entrada: unknown): string {
  if (typeof entrada !== 'string' || !CRON_DIARIO.test(entrada)) {
    throw new Error(ERROR);
  }
  return entrada;
}
function comprobarOpcionales(o: Record<string, unknown>): void {
  if ((o.habilitada && o.pausaHasta !== undefined) || (!o.habilitada && o.recuperarEl !== undefined)) {
    throw new Error(ERROR);
  }
}
function leerCamposConfiguracion(texto: string): Record<string, unknown> & { version: 1 | 2; habilitada: boolean } {
  let entrada: unknown;
  try {
    entrada = JSON.parse(texto);
  } catch {
    throw new Error(ERROR);
  }
  if (
    entrada === null ||
    typeof entrada !== 'object' ||
    Array.isArray(entrada) ||
    ![
      'cron,habilitada,version',
      'cron,habilitada,pausaHasta,version',
      'cron,habilitada,recuperarEl,version',
      'cron,habilitada,version,zona',
      'cron,habilitada,pausaHasta,version,zona',
      'cron,habilitada,recuperarEl,version,zona',
    ].includes(Object.keys(entrada).sort().join(','))
  ) {
    throw new Error(ERROR);
  }
  const o = entrada as Record<string, unknown>;
  if (
    (o.version !== 1 && o.version !== 2) ||
    typeof o.habilitada !== 'boolean' ||
    (o.version === 1 && o.zona !== undefined) ||
    (o.version === 2 && (o.zona !== 'Europe/Madrid' || o.cron !== CRON_LOCAL_MADRID))
  ) {
    throw new Error(ERROR);
  }
  return o as Record<string, unknown> & { version: 1 | 2; habilitada: boolean };
}
export function configuracionProgramadaDelEntorno(variables: VariablesDelEntorno): ConfiguracionProgramada | undefined {
  const texto = variables.FARO_ACTUALIZACION_PROGRAMADA;
  if (texto === undefined) {
    return undefined;
  }
  if (new TextEncoder().encode(texto).byteLength > MAX_CONFIGURACION_BYTES) {
    throw new Error(ERROR);
  }
  const o = leerCamposConfiguracion(texto);
  comprobarOpcionales(o);
  const cron = leerCronDiario(o.cron);
  return Object.freeze({
    version: o.version,
    ...(o.version === 2 ? { zona: 'Europe/Madrid' as const } : {}),
    habilitada: o.habilitada,
    cron,
    ...(o.pausaHasta === undefined ? {} : { pausaHasta: leerDiaPausa(o.pausaHasta) }),
    ...(o.recuperarEl === undefined ? {} : { recuperarEl: leerDiaPausa(o.recuperarEl) }),
  });
}
export function configuracionProgramadaDiferida(
  variables: VariablesDelEntorno,
): (() => ConfiguracionProgramada | undefined) | undefined {
  if (variables.FARO_ACTUALIZACION_PROGRAMADA === undefined) {
    return undefined;
  }
  const capturadas = Object.freeze({ FARO_ACTUALIZACION_PROGRAMADA: variables.FARO_ACTUALIZACION_PROGRAMADA });
  return () => configuracionProgramadaDelEntorno(capturadas);
}
