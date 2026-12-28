export const INTERRUMPIDA = 'Comprobación interrumpida por ';

export interface ResultadoDelMotor {
  readonly motor: string;
  readonly correcto: boolean;
  readonly detalle: string;
}

export async function ensayarEnOrden<Motor extends string>(
  motores: readonly Motor[],
  ensayo: {
    readonly preparar: (motor: Motor) => void;
    readonly ejecutar: (motor: Motor) => Promise<string>;
    readonly guardarResumen: (resultados: readonly ResultadoDelMotor[]) => void;
  },
): Promise<readonly ResultadoDelMotor[]> {
  const { preparar, ejecutar, guardarResumen } = ensayo;
  const resultados: ResultadoDelMotor[] = [];
  for (const motor of motores) {
    preparar(motor);
    try {
      resultados.push({ motor, correcto: true, detalle: await ejecutar(motor) });
    } catch (error) {
      resultados.push({ motor, correcto: false, detalle: String(error) });
      if (error instanceof Error && error.message.startsWith(INTERRUMPIDA)) {
        guardarResumen(resultados);
        throw error;
      }
    }
    guardarResumen(resultados);
  }
  return resultados;
}
