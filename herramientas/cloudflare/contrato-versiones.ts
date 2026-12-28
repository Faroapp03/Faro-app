export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type CodigoError =
  | 'entrada-invalida'
  | 'configuracion-incompatible'
  | 'artefacto-invalido'
  | 'wrangler-incierto'
  | 'resultado-invalido'
  | 'deployment-distinto'
  | 'acuse-invalido'
  | 'estado-distinto'
  | 'estado-atrasado';
export type EfectoError = 'ninguno' | 'rechazado' | 'incierto';
export class ErrorVersionesCloudflare extends Error {
  readonly codigo: CodigoError;
  efecto: EfectoError;
  constructor(codigo: CodigoError, efecto: EfectoError = 'ninguno') {
    super(codigo);
    this.codigo = codigo;
    this.efecto = efecto;
  }
}
export function exigir(condicion: unknown, codigo: CodigoError): asserts condicion {
  if (!condicion) {
    throw new ErrorVersionesCloudflare(codigo);
  }
}
export function objeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}
export function cerrado(valor: unknown, campos: string): valor is Record<string, unknown> {
  return objeto(valor) && Object.keys(valor).sort().join(',') === campos.split(',').sort().join(',');
}
export function texto(valor: unknown, patron: RegExp): valor is string {
  return typeof valor === 'string' && patron.test(valor);
}
