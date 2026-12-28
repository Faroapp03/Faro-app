export class MotorQueNoCoincide extends TypeError {
  override name = 'MotorQueNoCoincide';
}

const enEspera: ((respuesta: Response) => void)[] = [];
export const pedidas: string[] = [];

export function pedirAlMotorLocal(direccion: string): Promise<Response> {
  pedidas.push(direccion);
  return new Promise((resolver) => {
    enEspera.push(resolver);
  });
}

export function responderTodas(): void {
  for (const resolver of enEspera.splice(0)) {
    resolver(Response.json({}));
  }
}

export function escucharLaCarga(): () => void {
  return () => {};
}

export class MotorBloqueado extends TypeError {
  override name = 'MotorBloqueado';
}
