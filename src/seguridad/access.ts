import { ClavesNoDisponibles, crearVerificadorJwtRs256 } from './jwt-rs256.ts';

export const CABECERA_ACCESS = 'cf-access-jwt-assertion';
const RUTA_CLAVES = '/cdn-cgi/access/certs';
const DOMINIO_DE_EQUIPO = /^[a-z0-9-]+\.cloudflareaccess\.com$/;
const AVISO_CLAVES = 'No se ha podido completar la verificación de Cloudflare Access: la petición no pasa';
const AVISO_INTERNO = 'Error interno al verificar Cloudflare Access: la petición no pasa';
export type PeticionHttp = typeof fetch;
export type VerificadorAccess = (peticion: Request) => Promise<Readonly<Record<string, unknown>> | null>;
export interface AplicacionAccess {
  emisor: string;
  audiencia: string;
}

export function crearVerificadorAccess(
  aplicacion: AplicacionAccess,
  pedir: PeticionHttp,
  ahora: () => number,
): VerificadorAccess {
  const configuracion = { ...aplicacion };
  const verificar = crearVerificadorJwtRs256(
    { ...configuracion, urlClaves: `${configuracion.emisor}${RUTA_CLAVES}` },
    pedir,
    ahora,
  );
  return async (peticion) => {
    const token = peticion.headers.get(CABECERA_ACCESS) ?? '';
    try {
      return await verificar(token);
    } catch (error) {
      if (error instanceof ClavesNoDisponibles) {
        console.warn(AVISO_CLAVES);
      } else {
        console.error(AVISO_INTERNO);
      }
      return null;
    }
  };
}

export function emisorDelEquipo(equipo: string): string | null {
  const nombre = equipo
    .trim()
    .replace(/^https:\/\//, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  const dominio = nombre.includes('.') ? nombre : `${nombre}.cloudflareaccess.com`;
  return DOMINIO_DE_EQUIPO.test(dominio) ? `https://${dominio}` : null;
}
