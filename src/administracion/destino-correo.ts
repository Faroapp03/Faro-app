export const MAX_CORREO = 254;
const PROHIBIDOS = /[\s\p{Cc},;<>]/u;

export class DestinoCorreoInvalido extends Error {
  override readonly name = 'DestinoCorreoInvalido';
  constructor() {
    super('La dirección de correo de los avisos no es válida');
  }
}

function dominioValido(dominio: string): boolean {
  const etiquetas = dominio.split('.');
  return etiquetas.length >= 2 && etiquetas.every((etiqueta) => etiqueta.length > 0);
}

export function leerDestinoCorreo(valor: unknown): string {
  if (typeof valor !== 'string' || valor.length > MAX_CORREO || PROHIBIDOS.test(valor)) {
    throw new DestinoCorreoInvalido();
  }
  const partes = valor.split('@');
  const [local, dominio] = partes;
  if (partes.length !== 2 || !local || !dominio || !dominioValido(dominio)) {
    throw new DestinoCorreoInvalido();
  }
  const normalizado = `${local}@${dominio.toLowerCase()}`;
  if (normalizado.length > MAX_CORREO) {
    throw new DestinoCorreoInvalido();
  }
  return normalizado;
}
