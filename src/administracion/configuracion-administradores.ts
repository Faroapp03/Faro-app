import type { VariablesDelEntorno } from '../comun/entorno.ts';
import { correoDeAdministrador, MAX_ADMINISTRADORES_INICIALES } from './administradores.ts';
import { crearGrupoAccess, type DestinoGrupoAccess, type GrupoAccess } from './grupo-access.ts';

const CARACTERES_POR_CORREO = 255;
const MAX_SIEMBRA_CARACTERES = MAX_ADMINISTRADORES_INICIALES * CARACTERES_POR_CORREO;
const CUENTA = /^[0-9a-f]{32}$/;
const GRUPO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]{32,256}$/;

export const VARIABLES_SINCRONIZACION = [
  'FARO_ADMIN_ACCESS_CUENTA',
  'FARO_ADMIN_ACCESS_GRUPO',
  'FARO_ADMIN_ACCESS_TOKEN',
] as const;
export type VariableSincronizacion = (typeof VARIABLES_SINCRONIZACION)[number];
export type LecturaSincronizacion =
  | { readonly estado: 'configurada'; readonly destino: DestinoGrupoAccess }
  | { readonly estado: 'sin-configurar'; readonly falta: readonly VariableSincronizacion[] };

export function administradoresInicialesDelEntorno(variables: VariablesDelEntorno): readonly string[] {
  const texto = variables.FARO_ADMINISTRADORES_INICIALES?.trim() ?? '';
  if (texto === '') {
    return [];
  }
  const correos = texto.length <= MAX_SIEMBRA_CARACTERES ? texto.split(',').map(correoDeAdministrador) : [];
  const validos = correos.filter((correo): correo is string => correo !== null);
  if (
    validos.length === 0 ||
    validos.length !== correos.length ||
    validos.length > MAX_ADMINISTRADORES_INICIALES ||
    new Set(validos).size !== validos.length
  ) {
    throw new Error(
      `FARO_ADMINISTRADORES_INICIALES admite hasta ${MAX_ADMINISTRADORES_INICIALES} correos distintos separados por comas`,
    );
  }
  return validos;
}
export function segundoFactorExigidoDelEntorno(variables: VariablesDelEntorno): boolean {
  const valor = variables.FARO_ADMIN_EXIGIR_MFA ?? 'no';
  if (valor !== 'si' && valor !== 'no') {
    throw new Error('FARO_ADMIN_EXIGIR_MFA admite si o no');
  }
  return valor === 'si';
}
export function sincronizacionDelEntorno(variables: VariablesDelEntorno): LecturaSincronizacion {
  const formas: Readonly<Record<VariableSincronizacion, RegExp>> = {
    FARO_ADMIN_ACCESS_CUENTA: CUENTA,
    FARO_ADMIN_ACCESS_GRUPO: GRUPO,
    FARO_ADMIN_ACCESS_TOKEN: TOKEN,
  };
  const falta = VARIABLES_SINCRONIZACION.filter((nombre) => (variables[nombre] ?? '') === '');
  for (const nombre of VARIABLES_SINCRONIZACION) {
    const valor = variables[nombre] ?? '';
    if (valor !== '' && !formas[nombre].test(valor)) {
      throw new Error(`${nombre} no tiene la forma de un identificador de Cloudflare`);
    }
  }
  if (falta.length > 0) {
    return { estado: 'sin-configurar', falta };
  }
  return {
    estado: 'configurada',
    destino: {
      cuenta: variables.FARO_ADMIN_ACCESS_CUENTA as string,
      grupo: variables.FARO_ADMIN_ACCESS_GRUPO as string,
      token: variables.FARO_ADMIN_ACCESS_TOKEN as string,
    },
  };
}

export type EstadoSincronizacion =
  | { readonly estado: 'configurada' }
  | { readonly estado: 'sin-configurar'; readonly falta: readonly VariableSincronizacion[] };
export interface ConfiguracionAdministradores {
  readonly siembra: readonly string[];
  readonly sincronizacion: EstadoSincronizacion;
  readonly grupo?: GrupoAccess;
}
export const ADMINISTRADORES_SIN_CONFIGURAR: ConfiguracionAdministradores = Object.freeze({
  siembra: [],
  sincronizacion: Object.freeze({ estado: 'sin-configurar', falta: VARIABLES_SINCRONIZACION }),
});
export function configuracionAdministradoresDelEntorno(
  variables: VariablesDelEntorno,
  pedir: typeof fetch = fetch,
): ConfiguracionAdministradores {
  const siembra = administradoresInicialesDelEntorno(variables);
  const lectura = sincronizacionDelEntorno(variables);
  if (lectura.estado === 'sin-configurar') {
    return { siembra, sincronizacion: lectura };
  }
  return { siembra, sincronizacion: { estado: 'configurada' }, grupo: crearGrupoAccess(lectura.destino, pedir) };
}
