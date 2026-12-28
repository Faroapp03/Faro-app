export class MotorNoListo extends Error {
  override name = 'MotorNoListo';
}

const preparadas: unknown[] = [];
export const enviados: { operacion: string; cuerpo: Record<string, unknown> }[] = [];

export function prepararPasos(...respuestas: unknown[]) {
  preparadas.splice(0, preparadas.length, ...respuestas);
  enviados.length = 0;
}

export async function pedir(operacion: string, cuerpo: Record<string, unknown>) {
  enviados.push({ operacion, cuerpo: structuredClone(cuerpo) });
  const siguiente = preparadas.shift();
  if (siguiente instanceof Error) {
    throw siguiente;
  }
  if (siguiente === undefined) {
    throw new Error('motor-local-doble: la prueba no ha preparado más respuestas');
  }
  return siguiente as Record<string, unknown>;
}
