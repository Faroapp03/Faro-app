import type { TestEvent } from 'node:test/reporters';

const MAX_NIVELES_CAUSA = 4;

function describirCausa(causa: unknown, nivel: number): unknown {
  if (causa === undefined) {
    return undefined;
  }
  if (nivel >= MAX_NIVELES_CAUSA) {
    return '[límite de causas]';
  }
  return causa instanceof Error ? describirError(causa, nivel + 1) : String(causa);
}

function describirError(error: Error, nivel: number): unknown {
  const tipo = (error as Error & { failureType?: unknown }).failureType;
  return {
    nombre: error.name,
    mensaje: error.message,
    pila: error.stack,
    causa: describirCausa(error.cause, nivel),
    ...(typeof tipo === 'string' ? { tipoDeFallo: tipo } : {}),
  };
}

function serializarError(_clave: string, valor: unknown): unknown {
  return valor instanceof Error ? describirError(valor, 0) : valor;
}

export default async function* registrarPruebas(eventos: AsyncIterable<TestEvent>): AsyncGenerator<string> {
  const admitidos = new Set(['test:summary', 'test:fail', 'test:stderr', 'test:stdout', 'test:diagnostic']);
  for await (const evento of eventos) {
    if (admitidos.has(evento.type)) {
      yield `${JSON.stringify(evento, serializarError)}\n`;
    }
  }
}
