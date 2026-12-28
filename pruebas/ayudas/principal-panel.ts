import type { PrincipalAdministrativo } from '../../src/plataforma/acceso-administrativo.ts';

export function principalDePrueba(
  emisor: string,
  sujeto: string,
  correo: string | null = `${sujeto}@faro.invalid`.toLowerCase(),
  emitidoEn: number | null = 1,
): PrincipalAdministrativo {
  return { emisor, sujeto, correo, emitidoEn, segundoFactor: false };
}
export function principalConSegundoFactor(emisor: string, sujeto: string): PrincipalAdministrativo {
  return { ...principalDePrueba(emisor, sujeto), segundoFactor: true };
}
