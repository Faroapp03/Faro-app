import type { OfertaDeFormacion } from '../../motores/cursos/src/index.ts';
import type { UsoConectividad } from '../administracion/accesos.ts';
import type { DatosGlobales } from '../datos-globales/datos.ts';
import type { Datos, PoliticaReferencias } from '../dominio/tipos-paquete.ts';
import type { ObtenerDatosGlobales } from '../plataforma/datos-globales.ts';
import type { PuertaDelMotor } from '../plataforma/motor-de-cursos.ts';
import type { Firmador } from '../seguridad/firma.ts';
import { claveDeRed, type Limitadores } from '../seguridad/limitador.ts';
import {
  cabecerasApi,
  DemasiadasPeticiones,
  type Problema,
  type RespuestaDeError,
  respuestaConProblema,
  respuestaDeProblema,
} from './http.ts';
import type { ServidorDeAgentes } from './mcp/servidor-mcp.ts';
import type { ServidorDeSocios } from './socios/servidor-socios.ts';

export interface ContextoApi {
  readonly registrarAcceso: (uso: UsoConectividad) => Promise<void>;
  readonly datos: Datos;
  readonly datosGlobales?: DatosGlobales | null;
  readonly obtenerDatosGlobales?: ObtenerDatosGlobales;
  readonly obtenerPaquete?: (senal?: AbortSignal) => Promise<Datos>;
  readonly motorDeCursos: PuertaDelMotor;
  readonly firmador: Firmador;
  readonly politica: PoliticaReferencias;
  readonly oferta: OfertaDeFormacion;
  readonly caminoAMano: boolean;
  readonly origenesPermitidos: readonly string[];
  readonly limitadores: Limitadores;
  readonly ipDeCloudflare: boolean;
  readonly mcp: ServidorDeAgentes | null;
  readonly a2a: ServidorDeAgentes | null;
  readonly socios: ServidorDeSocios | null;
}

export type ManejadorRuta = (
  contexto: ContextoApi,
  peticion: Request,
  url: URL,
  parametros: string[],
) => Promise<Response>;

export function responder(contexto: ContextoApi, peticion: Request, estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: cabecerasApi(peticion, contexto.origenesPermitidos),
  });
}

export function responderProblema(contexto: ContextoApi, peticion: Request, respuesta: RespuestaDeError): Response {
  return respuestaConProblema(peticion, contexto.origenesPermitidos, respuesta);
}

export function responderUnProblema(contexto: ContextoApi, peticion: Request, cuerpo: Problema): Response {
  return responderProblema(contexto, peticion, respuestaDeProblema(cuerpo));
}

export function redDe(contexto: ContextoApi, peticion: Request): string {
  const ip = contexto.ipDeCloudflare ? peticion.headers.get('cf-connecting-ip') : null;
  return ip ? claveDeRed(ip) : 'local';
}

export async function exigirLecturaDeLaRed(contexto: ContextoApi, peticion: Request): Promise<void> {
  const { lecturas } = contexto.limitadores;
  if (!contexto.ipDeCloudflare || !lecturas) {
    return;
  }
  if (!(await lecturas(redDe(contexto, peticion)))) {
    throw new DemasiadasPeticiones();
  }
}
