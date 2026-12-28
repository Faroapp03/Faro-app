let responder: (ruta: string, opciones: RequestInit) => Promise<Response> = async () => {
  throw new Error('Motor local no preparado por la prueba');
};
export class MotorQueNoCoincide extends TypeError {
  override name = 'MotorQueNoCoincide';
}
export class MotorBloqueado extends TypeError {
  override name = 'MotorBloqueado';
}
export function fijarMotor(respuesta: typeof responder): void {
  responder = respuesta;
}
export function pedirAlMotorLocal(ruta: string, opciones: RequestInit): Promise<Response> {
  return responder(ruta, opciones);
}
