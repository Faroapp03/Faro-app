export const MAX_REVOCADOS = 4000;

export interface RevocacionesDeTokens {
  revocar(jti: string, caducaS: number): Promise<void>;
  revocado(jti: string): Promise<boolean>;
}

export class RevocacionesLlenas extends Error {
  override readonly name = 'RevocacionesLlenas';
}
