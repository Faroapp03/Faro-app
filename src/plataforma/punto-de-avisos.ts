import { leerTextoLimitado } from '../api/cuerpo.ts';
import {
  type Problema,
  problema,
  registrarErrorInterno,
  respuestaConProblema,
  respuestaDeError,
  respuestaDeProblema,
  SolicitudInvalida,
} from '../api/http.ts';
import { ESTADO_HTTP } from '../comun/estados-http.ts';
import { esObjeto } from '../comun/json.ts';
import { MS_POR_MINUTO, MS_POR_SEGUNDO } from '../comun/tiempo.ts';
import { avisosDelEnvio } from './avisos-del-navegador.ts';

export const TIPO_DE_LOS_INFORMES = 'application/reports+json';
export const MAX_INFORMES_POR_ENVIO = 20;
export const MAX_ENVIOS_POR_MINUTO = 30;
const TIPO_CSP = 'application/csp-report';
const METODO = 'POST';
const SUCESO = 'avisos del navegador';

export interface OpcionesDelPunto {
  registrar?: (linea: string) => void;
  ahora?: () => number;
}

export type PuntoDeAvisos = (peticion: Request) => Promise<Response>;

interface Ventana {
  inicio: number;
  envios: number;
}

function respuestaDeProblemaDelPunto(
  peticion: Request,
  cuerpo: Problema,
  cabeceras: Record<string, string> = {},
): Response {
  const respuesta = respuestaDeProblema(cuerpo);
  return respuestaConProblema(peticion, [], { ...respuesta, cabeceras: { ...respuesta.cabeceras, ...cabeceras } });
}

function tipoDeclarado(peticion: Request): string {
  const [tipo = ''] = (peticion.headers.get('content-type') ?? '').split(';');
  return tipo.trim().toLowerCase();
}

function cabeEnLaVentana(ventana: Ventana, ahora: number): true | number {
  if (ahora - ventana.inicio >= MS_POR_MINUTO) {
    ventana.inicio = ahora;
    ventana.envios = 0;
  }
  if (ventana.envios >= MAX_ENVIOS_POR_MINUTO) {
    return Math.max(1, Math.ceil((ventana.inicio + MS_POR_MINUTO - ahora) / MS_POR_SEGUNDO));
  }
  ventana.envios += 1;
  return true;
}

// Con report-to, WebKit envía un único aviso CSP sin edad. Usamos la hora de recepción.
function informeCsp(datos: unknown) {
  if (!esObjeto(datos)) {
    return null;
  }
  if (datos.type === 'csp-violation' && esObjeto(datos.body)) {
    return [{ type: datos.type, url: datos.url, age: datos.age === undefined ? 0 : datos.age, body: datos.body }];
  }
  const cuerpo = datos['csp-report'];
  if (!esObjeto(cuerpo)) {
    return null;
  }
  return [
    {
      type: 'csp-violation',
      url: cuerpo['document-uri'],
      age: 0,
      body: { effectiveDirective: cuerpo['effective-directive'] },
    },
  ];
}

async function registrarEnvio(
  peticion: Request,
  tipo: string,
  opciones: Required<OpcionesDelPunto>,
): Promise<Response> {
  let datos: unknown;
  try {
    datos = JSON.parse(await leerTextoLimitado(peticion));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new SolicitudInvalida('el cuerpo no es JSON');
    }
    throw error;
  }
  const origenPropio = new URL(peticion.url).origin;
  const informes = tipo === TIPO_CSP ? informeCsp(datos) : datos;
  const envio = avisosDelEnvio(informes, origenPropio, opciones.ahora(), MAX_INFORMES_POR_ENVIO);
  if (envio === null) {
    throw new SolicitudInvalida('el cuerpo no tiene el formato de informes indicado');
  }
  if (envio.avisos.length > 0 || Object.keys(envio.descartados).length > 0) {
    opciones.registrar(JSON.stringify({ suceso: SUCESO, ...envio }));
  }
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}

export function crearPuntoDeAvisos(opciones: OpcionesDelPunto = {}): PuntoDeAvisos {
  const completas: Required<OpcionesDelPunto> = {
    registrar: opciones.registrar ?? ((linea) => console.log(linea)),
    ahora: opciones.ahora ?? Date.now,
  };
  const ventana: Ventana = { inicio: Number.NEGATIVE_INFINITY, envios: 0 };
  return async (peticion) => {
    if (peticion.method !== METODO) {
      const detalle = `El punto de avisos solo admite ${METODO}.`;
      return respuestaDeProblemaDelPunto(
        peticion,
        problema(ESTADO_HTTP.metodoNoAdmitido, 'metodo_no_admitido', detalle),
        { allow: METODO },
      );
    }
    const tipo = tipoDeclarado(peticion);
    if (tipo !== TIPO_DE_LOS_INFORMES && tipo !== TIPO_CSP) {
      const detalle = `El cuerpo debe enviarse como ${TIPO_DE_LOS_INFORMES} o ${TIPO_CSP}.`;
      return respuestaDeProblemaDelPunto(peticion, problema(ESTADO_HTTP.tipoNoAdmitido, 'tipo_no_admitido', detalle));
    }
    const cabe = cabeEnLaVentana(ventana, completas.ahora());
    if (cabe !== true) {
      const detalle = 'El punto de avisos ha recibido muchos envíos. Vuelve a intentarlo más tarde.';
      const demasiados = problema(ESTADO_HTTP.demasiadasPeticiones, 'demasiadas_peticiones', detalle);
      return respuestaDeProblemaDelPunto(peticion, demasiados, { 'retry-after': String(cabe) });
    }
    try {
      return await registrarEnvio(peticion, tipo, completas);
    } catch (error) {
      const respuesta = respuestaDeError(error);
      if (respuesta.estado === ESTADO_HTTP.errorInterno) {
        registrarErrorInterno(peticion, error);
      }
      return respuestaConProblema(peticion, [], respuesta);
    }
  };
}
