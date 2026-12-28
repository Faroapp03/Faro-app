import {
  MODOS_FORMACION_ABIERTA,
  OFERTA_POR_DEFECTO,
  type OfertaDeFormacion,
} from '../../compartido/contratos/oferta-de-formacion.ts';
import { type ClaveDeFirma, ClavesDeFirmaInvalidas, clavesDeFirmaDe } from '../api/mcp/firma-de-respuesta.ts';
import { plazoDelEntorno } from '../api/plazo.ts';
import type { VariablesDelEntorno } from '../comun/entorno.ts';
import { CAMINO_A_MANO_POR_DEFECTO } from '../dominio/camino-a-mano.ts';

const SI_O_NO = ['si', 'no'] as const;

export class ErrorDeConfiguracion extends Error {
  override readonly name = 'ErrorDeConfiguracion';
}

interface SeguridadDelEntorno {
  secretoFirma?: string;
  secretoFirmaAnterior?: string;
}

export interface AgentesDelEntorno {
  mcp: boolean;
  a2a: boolean;
}

const AGENTES_POR_DEFECTO: AgentesDelEntorno = { mcp: false, a2a: false };

export interface OpcionesDelEntorno {
  oferta: OfertaDeFormacion;
  plazoMs: number;
  seguridad: SeguridadDelEntorno;
  caminoAMano: boolean;
  agentes: AgentesDelEntorno & { clavesFirmaMcp: ClaveDeFirma[] | null };
}

function siONo(variables: VariablesDelEntorno, nombre: string, porDefecto: boolean): boolean {
  return unoDe(variables, nombre, SI_O_NO, porDefecto ? 'si' : 'no') === 'si';
}

export function esUnoDe<T extends string>(valor: string | undefined, admitidos: readonly T[]): valor is T {
  return admitidos.some((admitido) => admitido === valor);
}

export function unoDe<T extends string>(
  variables: VariablesDelEntorno,
  nombre: string,
  admitidos: readonly T[],
  porDefecto: T,
): T {
  const valor = variables[nombre];
  if (valor === undefined) {
    return porDefecto;
  }
  if (!esUnoDe(valor, admitidos)) {
    throw new ErrorDeConfiguracion(`${nombre} admite ${admitidos.join(', ')} («${valor}»)`);
  }
  return valor;
}

export function mismasVariables(guardadas: Record<string, string>, actuales: Record<string, string>): boolean {
  const claves = Object.keys(actuales);
  return (
    Object.keys(guardadas).length === claves.length && claves.every((clave) => guardadas[clave] === actuales[clave])
  );
}

function ofertaDelEntorno(variables: VariablesDelEntorno): OfertaDeFormacion {
  return {
    formacionAbierta: unoDe(
      variables,
      'FARO_FORMACION_ABIERTA',
      MODOS_FORMACION_ABIERTA,
      OFERTA_POR_DEFECTO.formacionAbierta,
    ),
    citilabDePago: siONo(variables, 'FARO_CITILAB_PAGO', OFERTA_POR_DEFECTO.citilabDePago),
  };
}

function caminoAManoDelEntorno(variables: VariablesDelEntorno): boolean {
  return siONo(variables, 'FARO_CAMINO_A_MANO', CAMINO_A_MANO_POR_DEFECTO);
}

export function agentesDelEntorno(variables: VariablesDelEntorno): AgentesDelEntorno {
  return {
    mcp: siONo(variables, 'FARO_MCP', AGENTES_POR_DEFECTO.mcp),
    a2a: siONo(variables, 'FARO_A2A', AGENTES_POR_DEFECTO.a2a),
  };
}

function clavesFirmaMcpDelEntorno(variables: VariablesDelEntorno): ClaveDeFirma[] | null {
  try {
    return clavesDeFirmaDe(variables.FARO_FIRMA_MCP_CLAVES);
  } catch (error) {
    if (error instanceof ClavesDeFirmaInvalidas) {
      throw new ErrorDeConfiguracion(error.message);
    }
    throw error;
  }
}

function agentesAdministrados(variables: VariablesDelEntorno): AgentesDelEntorno {
  const agentes = agentesDelEntorno(variables);
  const api = siONo(variables, 'FARO_API_SOCIOS', false);
  const administrada = siONo(variables, 'FARO_ADMINISTRACION', false);
  if ((api || agentes.mcp || agentes.a2a) && !administrada) {
    throw new ErrorDeConfiguracion('La conectividad requiere la administración configurada');
  }
  return agentes;
}

export function opcionesDelEntorno(variables: VariablesDelEntorno): OpcionesDelEntorno {
  return {
    oferta: ofertaDelEntorno(variables),
    plazoMs: plazoDelEntorno(variables),
    seguridad: {
      ...(variables.FARO_SECRETO_FIRMA ? { secretoFirma: variables.FARO_SECRETO_FIRMA } : {}),
      ...(variables.FARO_SECRETO_FIRMA_ANTERIOR ? { secretoFirmaAnterior: variables.FARO_SECRETO_FIRMA_ANTERIOR } : {}),
    },
    caminoAMano: caminoAManoDelEntorno(variables),
    agentes: {
      ...agentesAdministrados(variables),
      clavesFirmaMcp: clavesFirmaMcpDelEntorno(variables),
    },
  };
}
