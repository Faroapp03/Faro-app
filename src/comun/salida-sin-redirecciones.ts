const PRIMER_ESTADO_REDIRECCION = 300;
const ULTIMO_ESTADO_REDIRECCION = 399;

export class RedireccionRechazada extends TypeError {
  constructor() {
    super('La respuesta es una redirección y no se sigue');
    this.name = 'RedireccionRechazada';
  }
}

export function esRedireccion(respuesta: Response): boolean {
  return (
    respuesta.type === 'opaqueredirect' ||
    respuesta.redirected ||
    (respuesta.status >= PRIMER_ESTADO_REDIRECCION && respuesta.status <= ULTIMO_ESTADO_REDIRECCION)
  );
}

export async function pedirSinRedirecciones(
  entrada: Request | URL | string,
  opciones?: RequestInit,
  pedir: typeof fetch = fetch,
): Promise<Response> {
  const respuesta = await pedir(entrada, { ...opciones, redirect: 'manual' });
  if (esRedireccion(respuesta)) {
    void respuesta.body?.cancel().catch(() => undefined);
    throw new RedireccionRechazada();
  }
  return respuesta;
}
