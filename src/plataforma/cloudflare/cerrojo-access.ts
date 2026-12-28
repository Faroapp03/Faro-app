import type { VariablesDelEntorno } from '../../comun/entorno.ts';
import { crearVerificadorAccess, emisorDelEquipo, type PeticionHttp } from '../../seguridad/access.ts';
import { comprobarVariablesDelServicio } from '../variables-del-servicio.ts';

export { CABECERA_ACCESS, type PeticionHttp } from '../../seguridad/access.ts';

const DECLARACION_DE_PRUEBAS = 'pruebas-con-relatos-ficticios';

export type Cerrojo = (peticion: Request) => Promise<boolean>;

export function cerrojoDelEntorno(
  env: VariablesDelEntorno,
  pedir: PeticionHttp = fetch,
  ahora: () => number = () => Date.now(),
): Cerrojo | null {
  comprobarVariablesDelServicio(env);
  const declaracion = env.FARO_ACCESS_DECLARACION;
  if (declaracion !== undefined && declaracion !== 'si' && declaracion !== DECLARACION_DE_PRUEBAS) {
    throw new TypeError('Declaración de acceso no válida');
  }
  if (declaracion !== DECLARACION_DE_PRUEBAS) {
    return null;
  }
  const emisor = emisorDelEquipo(env.FARO_ACCESS_EQUIPO ?? '');
  const audiencia = (env.FARO_ACCESS_AUD ?? '').trim();
  if (!emisor || !audiencia) {
    throw new Error(
      `Con FARO_ACCESS_DECLARACION=${DECLARACION_DE_PRUEBAS} la API solo atiende detrás de Cloudflare Access: faltan FARO_ACCESS_EQUIPO (<equipo>.cloudflareaccess.com) o FARO_ACCESS_AUD (la etiqueta AUD de la aplicación)`,
    );
  }
  const verificar = crearVerificadorAccess({ emisor, audiencia }, pedir, ahora);
  return async (peticion) => (await verificar(peticion)) !== null;
}
