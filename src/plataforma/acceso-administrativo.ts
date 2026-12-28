import { segundoFactorExigidoDelEntorno } from '../administracion/configuracion-administradores.ts';
import { esCorreoVerificado } from '../administracion/sesion-unica.ts';
import type { VariablesDelEntorno } from '../comun/entorno.ts';
import { MS_POR_SEGUNDO } from '../comun/tiempo.ts';
import { crearVerificadorAccess, emisorDelEquipo, type PeticionHttp } from '../seguridad/access.ts';

export interface PrincipalAdministrativo {
  readonly emisor: string;
  readonly sujeto: string;
  readonly correo: string | null;
  readonly emitidoEn: number | null;
  readonly segundoFactor: boolean;
}

const METODOS_SEGUNDO_FACTOR: ReadonlySet<string> = new Set(['mfa', 'otp', 'hwk', 'swk', 'fpt', 'face', 'iris']);
export class SegundoFactorRequerido extends Error {
  override readonly name = 'SegundoFactorRequerido';
  constructor() {
    super('Segundo factor requerido');
  }
}
function conSegundoFactor(amr: unknown): boolean {
  return Array.isArray(amr) && amr.some((metodo) => typeof metodo === 'string' && METODOS_SEGUNDO_FACTOR.has(metodo));
}

export type GuardiaAdministrativa = (peticion: Request) => Promise<PrincipalAdministrativo | null>;

const EQUIPO_ADMIN = /^(?:https:\/\/)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.cloudflareaccess\.com)?\/?$/;
const ESPACIOS_O_CONTROLES = /[\s\p{Cc}]/u;

function textoDeIdentidad(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.length > 0 && !ESPACIOS_O_CONTROLES.test(valor);
}

function aplicacionAdministrativa(env: VariablesDelEntorno): { emisor: string; audiencia: string } {
  const equipo = env.FARO_ADMIN_ACCESS_EQUIPO ?? '';
  const audiencia = env.FARO_ADMIN_ACCESS_AUD;
  const emisor = textoDeIdentidad(equipo) && EQUIPO_ADMIN.test(equipo) ? emisorDelEquipo(equipo) : null;
  if (!emisor || !textoDeIdentidad(audiencia)) {
    throw new Error(
      'FARO_ADMIN_ACCESS_EQUIPO y FARO_ADMIN_ACCESS_AUD son obligatorias y deben identificar una aplicación de Cloudflare Access válida',
    );
  }
  if (audiencia === env.FARO_ACCESS_AUD?.trim()) {
    throw new Error('FARO_ADMIN_ACCESS_AUD debe ser distinta de FARO_ACCESS_AUD');
  }
  return { emisor, audiencia };
}

function correoDe(valor: unknown): string | null {
  const correo = typeof valor === 'string' ? valor.toLowerCase() : null;
  return esCorreoVerificado(correo) ? correo : null;
}
function claimsAdministrativas(claims: Readonly<Record<string, unknown>>, ahora: number): boolean {
  const audiencias = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  return (
    audiencias.every(textoDeIdentidad) &&
    claims.type === 'app' &&
    !Object.hasOwn(claims, 'common_name') &&
    typeof claims.exp === 'number' &&
    Number.isFinite(claims.exp * MS_POR_SEGUNDO) &&
    claims.exp * MS_POR_SEGUNDO > ahora &&
    (claims.nbf === undefined ||
      (typeof claims.nbf === 'number' &&
        Number.isFinite(claims.nbf * MS_POR_SEGUNDO) &&
        claims.nbf * MS_POR_SEGUNDO <= ahora)) &&
    textoDeIdentidad(claims.sub)
  );
}

export function guardiaAdministrativaDelEntorno(
  env: VariablesDelEntorno,
  pedir: PeticionHttp = fetch,
  ahora: () => number = () => Date.now(),
): GuardiaAdministrativa {
  const aplicacion = aplicacionAdministrativa(env);
  const exigirSegundoFactor = segundoFactorExigidoDelEntorno(env);
  const verificar = crearVerificadorAccess(aplicacion, pedir, ahora);
  return async (peticion) => {
    const claims = await verificar(peticion);
    if (!claims || !claimsAdministrativas(claims, ahora()) || typeof claims.sub !== 'string') {
      return null;
    }
    const segundoFactor = conSegundoFactor(claims.amr);
    if (exigirSegundoFactor && !segundoFactor) {
      throw new SegundoFactorRequerido();
    }
    return Object.freeze({
      emisor: aplicacion.emisor,
      sujeto: claims.sub,
      correo: correoDe(claims.email),
      emitidoEn:
        typeof claims.iat === 'number' && Number.isSafeInteger(claims.iat) && claims.iat >= 0 ? claims.iat : null,
      segundoFactor,
    });
  };
}
