import { esIdioma, IDIOMA_POR_DEFECTO, IDIOMAS, type Idioma } from '../comun/idioma.ts';
import {
  ContratoIncompatible,
  OrigenNoPermitido,
  type RespuestaDeError,
  SolicitudInvalida,
  TIPO_JSON,
  TIPO_PROBLEMA,
  TipoNoAdmitido,
} from './errores.ts';
import { CABECERA_CONTRATO, CABECERA_PETICION, CONTRATO_API, CONTRATO_SIN_CABECERA } from './metadatos-http.ts';

export { leerCuerpoJson } from './cuerpo.ts';
export {
  contenidoNoAdmitido,
  DemasiadasPeticiones,
  PeticionCancelada,
  PlazoAgotado,
  type Problema,
  problema,
  type RespuestaDeError,
  registrarErrorInterno,
  respuestaDeError,
  respuestaDeProblema,
  SolicitudInvalida,
  TIPO_PROBLEMA,
} from './errores.ts';
export { CABECERA_CONTRATO, CABECERA_PETICION, CONTRATO_API, CONTRATO_SIN_CABECERA } from './metadatos-http.ts';

const PREFLIGHT_S = '600';

function origenPropio(peticion: Request): string {
  return new URL(peticion.url).origin;
}

function origenAdmitido(peticion: Request, origenesPermitidos: readonly string[]): boolean {
  const origen = peticion.headers.get('origin');
  if (origen !== null && origenesPermitidos.includes(origen)) {
    return true;
  }
  const sitio = peticion.headers.get('sec-fetch-site');
  if (sitio === 'cross-site') {
    return false;
  }
  if (origen === 'null') {
    return sitio === 'same-origin';
  }
  return origen === null || origen === origenPropio(peticion);
}

export function cabecerasApi(peticion: Request, origenesPermitidos: readonly string[]): Record<string, string> {
  const origen = peticion.headers.get('origin') ?? '';
  const permitido = origenesPermitidos.includes(origen);
  return {
    'content-type': `${TIPO_JSON}; charset=utf-8`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    vary: 'origin',
    [CABECERA_CONTRATO]: String(CONTRATO_API),
    ...(permitido
      ? {
          'access-control-allow-origin': origen,
          'access-control-expose-headers': `${CABECERA_CONTRATO}, ${CABECERA_PETICION}, retry-after`,
        }
      : {}),
  };
}

export interface PreflightAdmitido {
  readonly metodos: string;
  readonly cabeceras: string;
}

export function respuestaPreflight(
  peticion: Request,
  origenesPermitidos: readonly string[],
  admitidos: PreflightAdmitido,
): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...cabecerasApi(peticion, origenesPermitidos),
      'access-control-allow-methods': admitidos.metodos,
      'access-control-allow-headers': admitidos.cabeceras,
      'access-control-max-age': PREFLIGHT_S,
    },
  });
}

export function respuestaConProblema(
  peticion: Request,
  origenesPermitidos: readonly string[],
  { estado, cuerpo, cabeceras }: RespuestaDeError,
): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      ...cabecerasApi(peticion, origenesPermitidos),
      ...cabeceras,
      'content-type': `${TIPO_PROBLEMA}; charset=utf-8`,
    },
  });
}

export function comprobarContrato(peticion: Request): void {
  const declarado = peticion.headers.get(CABECERA_CONTRATO) ?? String(CONTRATO_SIN_CABECERA);
  if (declarado.trim() !== String(CONTRATO_API)) {
    throw new ContratoIncompatible();
  }
}

export function comprobarPeticionPost(peticion: Request, origenesPermitidos: readonly string[]): void {
  if (!origenAdmitido(peticion, origenesPermitidos)) {
    throw new OrigenNoPermitido();
  }
  const principal = (peticion.headers.get('content-type') ?? '').split(';')[0] as string;
  const tipo = principal.trim().toLowerCase();
  if (tipo !== TIPO_JSON) {
    throw new TipoNoAdmitido();
  }
}

export function idiomaDeLaConsulta(url: URL): Idioma {
  const pedido = url.searchParams.get('idioma');
  if (pedido === null) {
    return IDIOMA_POR_DEFECTO;
  }
  if (!esIdioma(pedido)) {
    throw new SolicitudInvalida(`el idioma tiene que ser ${IDIOMAS.join(' o ')}`);
  }
  return pedido;
}
