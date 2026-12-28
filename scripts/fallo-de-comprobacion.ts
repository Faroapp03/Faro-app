export const CODIGO_FALLO = 1;
const CODIGO_MAXIMO = 255;

export class FalloDeComprobacion extends Error {
  override name = 'FalloDeComprobacion';
  readonly codigo: number | undefined;

  constructor(mensaje: string, opciones: ErrorOptions & { readonly codigo?: number | undefined } = {}) {
    super(mensaje, opciones);
    this.codigo = opciones.codigo;
  }
}

export function codigoDeSalida(error: unknown): number {
  const codigo = error instanceof FalloDeComprobacion ? error.codigo : undefined;
  return codigo !== undefined && Number.isSafeInteger(codigo) && codigo > 0 && codigo <= CODIGO_MAXIMO
    ? codigo
    : CODIGO_FALLO;
}
