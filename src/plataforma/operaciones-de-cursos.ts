import type * as Motor from '../../motores/cursos/src/index.ts';
import type { Datos } from '../dominio/tipos-paquete.ts';

type ElMotor = typeof Motor;

export interface FormaDeLaOperacion {
  readonly datos: boolean;
}

export const OPERACIONES_DE_CURSOS = {
  catalogoDeCursos: { datos: true },
  formacionDelInforme: { datos: true },
  formacionDeLaOcupacion: { datos: true },
} as const satisfies Partial<Record<keyof ElMotor, FormaDeLaOperacion>>;

export type NombreDeOperacion = keyof typeof OPERACIONES_DE_CURSOS;

export function esOrigen(valor: unknown): valor is {
  readonly origenDeCursos: { readonly paquete: string; readonly archivo: string; readonly sha256: string };
} {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const origen = (valor as { origenDeCursos?: unknown }).origenDeCursos;
  return (
    typeof origen === 'object' &&
    origen !== null &&
    typeof (origen as { paquete?: unknown }).paquete === 'string' &&
    typeof (origen as { archivo?: unknown }).archivo === 'string' &&
    typeof (origen as { sha256?: unknown }).sha256 === 'string'
  );
}

type FuncionDe<N extends NombreDeOperacion> = ElMotor[N] extends (...argumentos: infer A) => infer V
  ? (...argumentos: A) => V
  : never;

type ParametrosDe<N extends NombreDeOperacion> = (typeof OPERACIONES_DE_CURSOS)[N]['datos'] extends true
  ? Parameters<FuncionDe<N>> extends [Datos, ...infer Resto]
    ? Resto
    : never
  : Parameters<FuncionDe<N>>;

export type ArgumentosDe<N extends NombreDeOperacion> = ParametrosDe<N>;
export type ValorDe<N extends NombreDeOperacion> = Awaited<ReturnType<FuncionDe<N>>>;

export function esGuardado(valor: unknown): valor is { readonly guardadoDeCursos: string } {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    typeof (valor as { guardadoDeCursos?: unknown }).guardadoDeCursos === 'string'
  );
}

export function esOperacion(nombre: unknown): nombre is NombreDeOperacion {
  return typeof nombre === 'string' && Object.hasOwn(OPERACIONES_DE_CURSOS, nombre);
}

export function aplicarOperacion(
  motor: object,
  nombre: NombreDeOperacion,
  datos: unknown,
  argumentos: readonly unknown[],
): unknown {
  const funcion = (motor as Record<string, unknown>)[nombre];
  if (typeof funcion !== 'function') {
    throw new TypeError(`al motor le falta ${nombre}`);
  }
  const conDatos = OPERACIONES_DE_CURSOS[nombre].datos ? [datos, ...argumentos] : argumentos;
  return (funcion as (...valores: unknown[]) => unknown)(...conDatos);
}

export type MensajeAlTrabajador =
  | { readonly tipo: 'guardar'; readonly clave: string; readonly valor: unknown }
  | {
      readonly tipo: 'operacion';
      readonly id: number;
      readonly nombre: NombreDeOperacion;
      readonly datos: string | null;
      readonly argumentos: readonly unknown[];
    };

export type MensajeDelTrabajador =
  | { readonly tipo: 'listo' }
  | { readonly tipo: 'sin-motor'; readonly motivo: 'ausente' | 'averiado'; readonly detalle: string }
  | { readonly tipo: 'hecho'; readonly id: number; readonly valor: unknown }
  | { readonly tipo: 'fallo'; readonly id: number; readonly detalle: string };
