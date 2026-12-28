export class MotorQueNoCoincide extends TypeError {
  override name = 'MotorQueNoCoincide';
}

let fallo: unknown = null;
export const pedidas: string[] = [];

export function fijarFallo(error: unknown): void {
  fallo = error;
}

export async function pedirAlMotorLocal(direccion: string): Promise<Response> {
  pedidas.push(direccion);
  if (fallo) {
    throw fallo;
  }
  return Response.json({});
}

export function escucharLaCarga(): () => void {
  return () => {};
}

export class MotorBloqueado extends TypeError {
  override name = 'MotorBloqueado';
}

export class CopiaDelPaqueteIncompleta extends TypeError {
  override name = 'CopiaDelPaqueteIncompleta';
}
