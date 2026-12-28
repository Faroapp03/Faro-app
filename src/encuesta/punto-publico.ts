import { ESTADO_HTTP } from '../comun/estados-http.ts';
import { MS_POR_MINUTO, MS_POR_SEGUNDO } from '../comun/tiempo.ts';
import { MAX_ENVIOS_ABIERTOS_POR_MINUTO } from './abierta-sqlite.ts';
import { huellaDelCodigo, leerCodigo } from './codigos.ts';
import { type AlmacenEncuesta, EncuestaInvalida, leerRespuestas, objetoCerrado } from './contrato.ts';

export const RUTA_DE_LA_ENCUESTA = '/encuesta/responder';
export const RUTA_DE_LA_ENCUESTA_ABIERTA = '/encuesta/responder-abierta';
export const RUTA_ESTADO_ABIERTA = '/encuesta/estado-abierta';
export const MAX_CUERPO_ENCUESTA_BYTES = 1024;
export const MAX_ENVIOS_POR_MINUTO = 60;
const METODO = 'POST';
const TIPO = 'application/json';
export const CODIGO_NO_VALIDO = 'codigo_no_valido';

export interface OpcionesDelPuntoDeEncuesta {
  readonly ahora?: () => number;
}
export type PuntoDeEncuesta = (
  peticion: Request,
  almacen: Pick<AlmacenEncuesta, 'responder'> | undefined,
) => Promise<Response>;

function respuesta(datos: object, estado: number, cabeceras: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
      ...cabeceras,
    },
  });
}
async function cuerpoLimitado(peticion: Request): Promise<string | null> {
  const declarada = peticion.headers.get('content-length');
  if (declarada !== null && (!/^(0|[1-9]\d*)$/.test(declarada) || Number(declarada) > MAX_CUERPO_ENCUESTA_BYTES)) {
    return null;
  }
  const lector = peticion.body?.getReader();
  if (!lector) {
    return null;
  }
  const decodificador = new TextDecoder('utf-8', { fatal: true });
  let leidos = 0;
  let texto = '';
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) {
        return texto + decodificador.decode();
      }
      leidos += value.byteLength;
      if (leidos > MAX_CUERPO_ENCUESTA_BYTES) {
        await lector.cancel();
        return null;
      }
      texto += decodificador.decode(value, { stream: true });
    }
  } catch (error) {
    if (error instanceof TypeError) {
      return null;
    }
    throw error;
  }
}
function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new EncuestaInvalida();
    }
    throw error;
  }
}
function leerEnvio(texto: string) {
  const o = objetoCerrado(leerJson(texto), ['codigo', 'respuestas']);
  return { codigo: o.codigo, respuestas: o.respuestas };
}
async function atender(peticion: Request, almacen: Pick<AlmacenEncuesta, 'responder'>): Promise<Response> {
  const texto = await cuerpoLimitado(peticion);
  if (texto === null) {
    return respuesta({ error: 'solicitud_invalida' }, ESTADO_HTTP.solicitudIncorrecta);
  }
  let envio: ReturnType<typeof leerEnvio>;
  try {
    envio = leerEnvio(texto);
  } catch (error) {
    if (error instanceof EncuestaInvalida) {
      return respuesta({ error: 'solicitud_invalida' }, ESTADO_HTTP.solicitudIncorrecta);
    }
    throw error;
  }
  let codigo: ReturnType<typeof leerCodigo>;
  try {
    codigo = leerCodigo(envio.codigo);
  } catch (error) {
    if (error instanceof EncuestaInvalida) {
      return respuesta({ error: CODIGO_NO_VALIDO }, ESTADO_HTTP.conflicto);
    }
    throw error;
  }
  let celdas: ReturnType<typeof leerRespuestas>;
  try {
    celdas = leerRespuestas(codigo.tipo, envio.respuestas);
  } catch (error) {
    if (error instanceof EncuestaInvalida) {
      return respuesta({ error: 'solicitud_invalida' }, ESTADO_HTTP.solicitudIncorrecta);
    }
    throw error;
  }
  const aceptada = await almacen.responder({ huella: huellaDelCodigo(codigo.codigo), tipo: codigo.tipo, celdas });
  return aceptada
    ? respuesta({ estado: 'registrada' }, ESTADO_HTTP.correcto)
    : respuesta({ error: CODIGO_NO_VALIDO }, ESTADO_HTTP.conflicto);
}

type AlmacenAbierto = Pick<AlmacenEncuesta, 'responderAbierta'>;
async function atenderAbierta(peticion: Request, almacen: AlmacenAbierto): Promise<Response> {
  const texto = await cuerpoLimitado(peticion);
  let celdas: ReturnType<typeof leerRespuestas>;
  try {
    if (texto === null) {
      throw new EncuestaInvalida();
    }
    celdas = leerRespuestas('participante', objetoCerrado(leerJson(texto), ['respuestas']).respuestas);
  } catch (error) {
    if (error instanceof EncuestaInvalida) {
      return respuesta({ error: 'solicitud_invalida' }, ESTADO_HTTP.solicitudIncorrecta);
    }
    throw error;
  }
  const resultado = await almacen.responderAbierta(celdas);
  if (resultado.estado === 'limitada') {
    return limiteAlcanzado(resultado.espera);
  }
  return resultado.estado === 'registrada'
    ? respuesta({ estado: 'registrada' }, ESTADO_HTTP.correcto)
    : respuesta({ error: 'no_disponible' }, ESTADO_HTTP.prohibido);
}

function limiteAlcanzado(espera: number) {
  return respuesta({ error: 'demasiadas_peticiones' }, ESTADO_HTTP.demasiadasPeticiones, {
    'retry-after': String(espera),
  });
}

function cabeEnLaVentana(ventana: { inicio: number; envios: number }, instante: number, limite: number): true | number {
  if (instante - ventana.inicio >= MS_POR_MINUTO) {
    ventana.inicio = instante;
    ventana.envios = 0;
  }
  if (ventana.envios >= limite) {
    return Math.max(1, Math.ceil((ventana.inicio + MS_POR_MINUTO - instante) / MS_POR_SEGUNDO));
  }
  ventana.envios += 1;
  return true;
}
export function crearPuntoDeEncuesta(opciones: OpcionesDelPuntoDeEncuesta = {}): PuntoDeEncuesta {
  return crearPunto(atender, opciones, MAX_ENVIOS_POR_MINUTO);
}
export function crearPuntoDeEncuestaAbierta(opciones: OpcionesDelPuntoDeEncuesta = {}) {
  return crearPunto(atenderAbierta, opciones, MAX_ENVIOS_ABIERTOS_POR_MINUTO);
}
function crearPunto<T>(
  atenderPeticion: (peticion: Request, almacen: T) => Promise<Response>,
  opciones: OpcionesDelPuntoDeEncuesta,
  limite: number,
): (peticion: Request, almacen: T | undefined) => Promise<Response> {
  const ahora = opciones.ahora ?? Date.now;
  const ventana = { inicio: Number.NEGATIVE_INFINITY, envios: 0 };
  return async (peticion, almacen) => {
    if (peticion.method !== METODO) {
      return respuesta({ error: 'metodo_no_admitido' }, ESTADO_HTTP.metodoNoAdmitido, { allow: METODO });
    }
    const [tipo = ''] = (peticion.headers.get('content-type') ?? '').split(';');
    if (tipo.trim().toLowerCase() !== TIPO) {
      return respuesta({ error: 'tipo_no_admitido' }, ESTADO_HTTP.tipoNoAdmitido);
    }
    const cabe = cabeEnLaVentana(ventana, ahora(), limite);
    if (cabe !== true) {
      return limiteAlcanzado(cabe);
    }
    if (!almacen) {
      return respuesta({ error: 'no_disponible' }, ESTADO_HTTP.noDisponible);
    }
    try {
      return await atenderPeticion(peticion, almacen);
    } catch {
      return respuesta({ error: 'no_disponible' }, ESTADO_HTTP.noDisponible);
    }
  };
}

export async function responderEstadoAbierta(
  peticion: Request,
  leerDisponible?: () => Promise<boolean>,
): Promise<Response> {
  if (peticion.method !== 'GET') {
    return respuesta({ error: 'metodo_no_admitido' }, ESTADO_HTTP.metodoNoAdmitido, { allow: 'GET' });
  }
  const disponible = await leerDisponible?.().catch(() => undefined);
  return disponible === undefined
    ? respuesta({ error: 'no_disponible' }, ESTADO_HTTP.noDisponible)
    : respuesta({ disponible }, ESTADO_HTTP.correcto);
}
