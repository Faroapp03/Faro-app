import { EntradaInvalida } from './errores.ts';
import { esGrupoValido, tituloIsco } from './grupos.ts';
import type { Entrada } from './tipos-entrada.ts';
import type { Datos } from './tipos-paquete.ts';

export { MAX_OCUPACION_PERSONA } from '../comun/protocolo-web.ts';

export type CodigosOcupacion = Pick<Entrada, 'ocupacionEsco' | 'isco08' | 'isco08Secundario'>;

export interface OcupacionConfirmada {
  esco: string | null;
  isco08: string;
  secundario: string | null;
}

function desdeEsco(datos: Datos, esco: string, isco08: string | undefined): Omit<OcupacionConfirmada, 'secundario'> {
  const ocupacion = Object.hasOwn(datos.esco.ocupaciones, esco) ? datos.esco.ocupaciones[esco] : null;
  if (!ocupacion) {
    throw new EntradaInvalida(`Ocupación ESCO desconocida: ${esco}`);
  }
  if (isco08 !== undefined && isco08 !== ocupacion.isco08) {
    throw new EntradaInvalida(`La ocupación ESCO ${esco} no pertenece al grupo ${isco08}`);
  }
  return { esco, isco08: ocupacion.isco08 };
}

function grupoComprobado(datos: Datos, isco08: string): string {
  if (!esGrupoValido(datos, isco08)) {
    throw new EntradaInvalida(`Grupo ISCO-08 desconocido: ${isco08}`);
  }
  return isco08;
}

function secundarioComprobado(datos: Datos, secundario: string | undefined, principal: string): string | null {
  if (secundario === undefined) {
    return null;
  }
  if (secundario === principal) {
    throw new EntradaInvalida('El segundo grupo es el mismo que el primero');
  }
  return grupoComprobado(datos, secundario);
}

export function resolverOcupacion(datos: Datos, codigos: CodigosOcupacion): OcupacionConfirmada {
  const { ocupacionEsco, isco08, isco08Secundario } = codigos;
  let principal: Omit<OcupacionConfirmada, 'secundario'>;
  if (ocupacionEsco !== undefined) {
    principal = desdeEsco(datos, ocupacionEsco, isco08);
  } else if (isco08 !== undefined) {
    principal = { esco: null, isco08: grupoComprobado(datos, isco08) };
  } else {
    throw new EntradaInvalida('Indica el grupo de ocupación o la ocupación ESCO');
  }
  return { ...principal, secundario: secundarioComprobado(datos, isco08Secundario, principal.isco08) };
}

function tituloEsco(datos: Datos, esco: string): string | null {
  return Object.hasOwn(datos.esco.ocupaciones, esco)
    ? (datos.esco.ocupaciones[esco] as Datos['esco']['ocupaciones'][string]).titulo
    : null;
}

export function nombreDeLaOcupacion(datos: Datos, ocupacion: Pick<OcupacionConfirmada, 'esco' | 'isco08'>): string {
  const titulo = ocupacion.esco === null ? tituloIsco(datos, ocupacion.isco08) : tituloEsco(datos, ocupacion.esco);
  if (titulo === null) {
    throw new EntradaInvalida(`No está en el catálogo: ${ocupacion.esco ?? ocupacion.isco08}`);
  }
  return [...new Set(titulo.split('/').map((forma) => forma.trim()))].join(' / ');
}
