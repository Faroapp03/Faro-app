import { registrarErrorOperativo } from '../errores.ts';
import type { AlmacenAccesoPublico, CuentaDeAcceso } from './almacen-publico.ts';
import { RevocacionesLlenas } from './revocaciones.ts';

export class AccesoPublicoNoDisponible extends Error {
  override readonly name = 'AccesoPublicoNoDisponible';

  constructor() {
    super('El almacenamiento de conectividad no está disponible ahora.');
  }
}

export async function operacionPublica<T>(operacion: () => Promise<T>): Promise<T> {
  try {
    return await operacion();
  } catch (error) {
    if (error instanceof RevocacionesLlenas) {
      throw error;
    }
    registrarErrorOperativo('registro-conectividad', error);
    throw new AccesoPublicoNoDisponible();
  }
}

export function consumirPublico(almacen: AlmacenAccesoPublico, cuentas: readonly CuentaDeAcceso[]): Promise<boolean> {
  return operacionPublica(() => almacen.consumir(cuentas));
}
