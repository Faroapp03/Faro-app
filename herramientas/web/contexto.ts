import type { ResumenDelGrafo } from './empaquetado.ts';

export interface ContextoWeb {
  readonly web: string;
  readonly paquete: string;
  readonly motor: ReadonlyMap<string, Uint8Array>;
  readonly paqueteNavegador?: ReadonlyMap<string, Uint8Array>;
  readonly grafoEmitido?: ResumenDelGrafo;
  readonly firmas?: readonly (readonly [ruta: string, sha256: string])[];
  readonly raices?: readonly Readonly<{ algoritmo: string; id: string; publica: string }>[];
}
