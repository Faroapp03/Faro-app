import type { RevocacionesDeTokens } from './revocaciones.ts';
export interface CuentaDeAcceso {
  readonly clave: string;
  readonly limite: number;
  readonly ventanaMs: number;
}
export interface AlmacenAccesoPublico extends RevocacionesDeTokens {
  consumir(cuentas: readonly CuentaDeAcceso[]): Promise<boolean>;
}
