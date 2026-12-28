export type CodigoErrorDeProcesamiento = 'no_configurado' | 'salida_invalida';

export class ErrorDeProcesamiento extends Error {
  readonly codigo: CodigoErrorDeProcesamiento;
  constructor(codigo: CodigoErrorDeProcesamiento, mensaje: string) {
    super(mensaje);
    this.codigo = codigo;
  }
}
