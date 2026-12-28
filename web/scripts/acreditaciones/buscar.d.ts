export function buscar(
  consulta: string,
  idioma: 'es' | 'ca',
  opciones: { signal: AbortSignal; timeoutMs: number },
): Promise<{ esco: string }[]>;
