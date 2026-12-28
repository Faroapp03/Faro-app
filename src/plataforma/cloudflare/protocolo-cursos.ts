import type { MotivoSinMotor } from '../motor-de-cursos.ts';
import { esOperacion, type NombreDeOperacion } from '../operaciones-de-cursos.ts';

export const DIRECCION_DE_CURSOS = 'https://cursos.faro.interno/operar';

export const HUELLA_DEL_PAQUETE = '';

export interface PeticionACursos {
  readonly tipo: 'operacion';
  readonly nombre: NombreDeOperacion;
  readonly argumentos: readonly unknown[];
  readonly huellaPaquete: string;
}

export type RespuestaDeCursos =
  | { readonly ok: true; readonly valor: unknown; readonly huellaPaquete: string }
  | { readonly ok: false; readonly motivo: MotivoSinMotor; readonly detalle: string; readonly huellaPaquete: string };

export function leerPeticionACursos(valor: unknown): PeticionACursos | null {
  if (typeof valor !== 'object' || valor === null) {
    return null;
  }
  const { tipo, nombre, argumentos, huellaPaquete } = valor as Record<string, unknown>;
  if (tipo === 'operacion' && esOperacion(nombre) && Array.isArray(argumentos) && typeof huellaPaquete === 'string') {
    return { tipo, nombre, argumentos, huellaPaquete };
  }
  return null;
}

export function leerRespuestaDeCursos(valor: unknown): RespuestaDeCursos | null {
  if (typeof valor !== 'object' || valor === null) {
    return null;
  }
  const { ok, valor: dado, motivo, detalle, huellaPaquete } = valor as Record<string, unknown>;
  if (typeof huellaPaquete !== 'string') {
    return null;
  }
  if (ok === true && Object.hasOwn(valor, 'valor')) {
    return { ok, valor: dado, huellaPaquete };
  }
  if (
    ok === false &&
    (motivo === 'ausente' || motivo === 'averiado' || motivo === 'bloqueado') &&
    typeof detalle === 'string'
  ) {
    return { ok, motivo, detalle, huellaPaquete };
  }
  return null;
}
