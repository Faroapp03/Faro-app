import { OFERTA_POR_DEFECTO, type OfertaDeFormacion } from '../../compartido/contratos/oferta-de-formacion.ts';
import { prepararBuscador } from '../../motores/ocupaciones/src/index.ts';
import { ESTADO_HTTP } from '../comun/estados-http.ts';
import type { DatosGlobales } from '../datos-globales/datos.ts';
import { CAMINO_A_MANO_POR_DEFECTO } from '../dominio/camino-a-mano.ts';
import type { Datos, PoliticaReferencias } from '../dominio/tipos-paquete.ts';
import type { ObtenerDatosGlobales } from '../plataforma/datos-globales.ts';
import { motorDeCursos, type PuertaDelMotor, puertaConSusDatos } from '../plataforma/motor-de-cursos.ts';
import { crearFirmador, type SecretoDeFirma } from '../seguridad/firma.ts';
import { crearLimitadores, type Limitadores } from '../seguridad/limitador.ts';
import { atenderA2a, responderTarjeta } from './a2a/servidor-a2a.ts';
import { RUTA_A2A, RUTA_TARJETA } from './a2a/tarjeta.ts';
import { type ContextoApi, exigirLecturaDeLaRed, type ManejadorRuta, responderProblema } from './contexto-api.ts';
import {
  type AdministracionApi,
  type CapacidadesAdministradas,
  capturarDisponibilidad,
  type DisponibilidadConectividad,
  problemaDeControles,
  proyectarControles,
} from './controles-administrativos.ts';
import { clonarPeticionConSenal } from './cuerpo-local.ts';
import { RUTA_ESTADO_CONECTIVIDAD, responderEstadoConectividad } from './estado-conectividad.ts';
import {
  CABECERA_CONTRATO,
  CABECERA_PETICION,
  comprobarContrato,
  problema,
  type RespuestaDeError,
  registrarErrorInterno,
  respuestaDeError,
  respuestaDeProblema,
  respuestaPreflight,
} from './http.ts';
import { type ClaveDeFirma, crearFirmadorMcp } from './mcp/firma-de-respuesta.ts';
import { atenderMcp, crearServidorDeAgentes, RUTA_MCP, type ServidorDeAgentes } from './mcp/servidor-mcp.ts';
import { exigirOpcionesApi } from './opciones-api.ts';
import { dentroDelPlazo, PLAZO_PETICION_MS } from './plazo.ts';
import { registradorAdministrado } from './registro-operativo.ts';
import { cursos, cursosCon } from './rutas/cursos.ts';
import { grupo, hijos } from './rutas/grupos.ts';
import { buscar, ficha } from './rutas/ocupaciones.ts';
import { salud } from './rutas/salud.ts';
import { atenderApiDeSocios, esDeLaApiDeSocios } from './socios/api-de-socios.ts';
import { responderDescubrimientoOAuth } from './socios/descubrimiento-oauth.ts';
import { crearServidorDeSocios, type OpcionesDeSocios } from './socios/servidor-socios.ts';

const ADMITIDOS_EN_LA_API = {
  metodos: 'GET',
  cabeceras: `content-type, ${CABECERA_CONTRATO}`,
};

interface OpcionesDeSeguridad {
  limitadores?: Partial<Limitadores>;
  secretoFirma?: SecretoDeFirma;
  secretoFirmaAnterior?: SecretoDeFirma;
  ipDeCloudflare?: boolean;
}

interface OpcionesDeLosAgentes {
  mcp?: boolean | Partial<ServidorDeAgentes>;
  a2a?: boolean | Partial<ServidorDeAgentes>;
  clavesFirmaMcp?: ClaveDeFirma[] | null;
  socios?: OpcionesDeSocios | null;
}

export interface OpcionesApi {
  datos: Datos;
  datosGlobales?: DatosGlobales | null;
  obtenerDatosGlobales?: ObtenerDatosGlobales;
  obtenerPaquete?: (senal?: AbortSignal) => Promise<Datos>;
  origenesPermitidos: readonly string[];
  politicaReferencias?: PoliticaReferencias;
  oferta?: OfertaDeFormacion;
  plazoMs?: number;
  seguridad?: OpcionesDeSeguridad;
  caminoAMano?: boolean;
  agentes?: OpcionesDeLosAgentes;
  administracion?: AdministracionApi;
  motorDeCursos?: PuertaDelMotor;
  buscadorAlCrear?: boolean;
}

export interface Ruta {
  metodo: 'GET';
  patron: RegExp;
  manejar: ManejadorRuta;
}

export const RUTAS_API: readonly Ruta[] = [
  { metodo: 'GET', patron: /^\/api\/salud$/, manejar: salud },
  { metodo: 'GET', patron: /^\/api\/ocupaciones$/, manejar: buscar },
  { metodo: 'GET', patron: /^\/api\/ocupaciones\/([\d.]+)$/, manejar: ficha },
  { metodo: 'GET', patron: /^\/api\/grupos$/, manejar: hijos },
  { metodo: 'GET', patron: /^\/api\/grupos\/(\d+)$/, manejar: grupo },
  { metodo: 'GET', patron: /^\/api\/cursos$/, manejar: cursos },
];

function rutasConElMotor(puerta: PuertaDelMotor | undefined): readonly Ruta[] {
  if (!puerta) {
    return RUTAS_API;
  }
  const propias = new Map<ManejadorRuta, ManejadorRuta>([[cursos, cursosCon(puerta)]]);
  return RUTAS_API.map((ruta) => ({ ...ruta, manejar: propias.get(ruta.manejar) ?? ruta.manejar }));
}

export type ResponderApi = (peticion: Request, controlesCapturados?: DisponibilidadConectividad) => Promise<Response>;

function rutaDeAgentes(contexto: ContextoApi, camino: string, peticion: Request): Promise<Response> | null {
  if (contexto.socios && esDeLaApiDeSocios(camino)) {
    return atenderApiDeSocios(contexto, contexto.socios, peticion, camino);
  }
  if (contexto.mcp && camino === RUTA_MCP) {
    return atenderMcp(contexto, contexto.mcp, peticion);
  }
  if (contexto.a2a && camino === RUTA_A2A) {
    return atenderA2a(contexto, contexto.a2a, peticion);
  }
  if (contexto.a2a && camino === RUTA_TARJETA) {
    return responderTarjeta(contexto, peticion);
  }
  return null;
}

function metodosDelCamino(camino: string): string[] {
  const metodos = RUTAS_API.filter(({ patron }) => patron.test(camino)).map(({ metodo }) => metodo);
  return metodos.length === 0 ? [] : [...new Set(metodos), 'OPTIONS'];
}

export function caminoDeLaRuta(ruta: string): string {
  let fin = ruta.length;
  while (fin > 0 && ruta[fin - 1] === '/') {
    fin -= 1;
  }
  return ruta.slice(0, fin);
}

export function problemaSinRuta(camino: string): RespuestaDeError {
  const admitidos = metodosDelCamino(camino);
  if (admitidos.length > 0) {
    const lista = admitidos.join(', ');
    const detalle = `Esta ruta admite ${lista}.`;
    const respuesta = respuestaDeProblema(problema(ESTADO_HTTP.metodoNoAdmitido, 'metodo_no_admitido', detalle));
    return { ...respuesta, cabeceras: { allow: lista } };
  }
  const desconocida = problema(ESTADO_HTTP.noEncontrado, 'ruta_desconocida', 'La API de Faro no tiene esta ruta.', {
    error: 'ruta desconocida',
  });
  return respuestaDeProblema(desconocida);
}

async function encaminar(contexto: ContextoApi, peticion: Request, rutas: readonly Ruta[]): Promise<Response> {
  const url = new URL(peticion.url);
  const camino = caminoDeLaRuta(url.pathname);
  const descubrimiento = responderDescubrimientoOAuth(contexto, peticion, camino);
  if (descubrimiento) {
    return descubrimiento;
  }
  const deAgentes = rutaDeAgentes(contexto, camino, peticion);
  if (deAgentes) {
    return deAgentes;
  }
  if (peticion.method === 'OPTIONS') {
    return respuestaPreflight(peticion, contexto.origenesPermitidos, ADMITIDOS_EN_LA_API);
  }
  comprobarContrato(peticion);
  for (const { metodo, patron, manejar } of rutas) {
    const coincidencia = peticion.method === metodo ? patron.exec(camino) : null;
    if (!coincidencia) {
      continue;
    }
    await exigirLecturaDeLaRed(contexto, peticion);
    const preparado =
      contexto.obtenerPaquete && manejar !== salud
        ? { ...contexto, datos: await contexto.obtenerPaquete(peticion.signal) }
        : contexto;
    return manejar(preparado, peticion, url, coincidencia.slice(1));
  }
  return responderProblema(contexto, peticion, problemaSinRuta(camino));
}

function responderError(contexto: ContextoApi, peticion: Request, error: unknown): Response {
  const respuesta = responderProblema(contexto, peticion, respuestaDeError(error));
  if (respuesta.status === ESTADO_HTTP.errorInterno) {
    respuesta.headers.set(CABECERA_PETICION, registrarErrorInterno(peticion, error));
  }
  return respuesta;
}

function limitadoresDe(dados: Partial<Limitadores> = {}): Limitadores {
  const porDefecto = crearLimitadores();
  return {
    lecturas: dados.lecturas ?? porDefecto.lecturas,
  };
}

function servidorDeAgentesDe(agente: OpcionesDeLosAgentes['mcp' | 'a2a']): ServidorDeAgentes | null {
  return agente ? crearServidorDeAgentes(agente === true ? {} : agente) : null;
}

async function servidorMcpDe({ mcp, clavesFirmaMcp }: OpcionesDeLosAgentes): Promise<ServidorDeAgentes | null> {
  if (!mcp || !clavesFirmaMcp) {
    return servidorDeAgentesDe(mcp);
  }
  const firmador = await crearFirmadorMcp(clavesFirmaMcp);
  return crearServidorDeAgentes({ ...(mcp === true ? {} : mcp), firmador });
}

function puertaDe({ motorDeCursos: puerta, datos }: OpcionesApi): PuertaDelMotor {
  return puertaConSusDatos(puerta ?? motorDeCursos, datos);
}

async function crearContexto(opciones: OpcionesApi): Promise<ContextoApi> {
  const { seguridad = {}, agentes = {}, datosGlobales = null, obtenerDatosGlobales, obtenerPaquete } = opciones;
  const socios = opciones.administracion ? opciones.administracion.socios : agentes.socios;
  return {
    datos: opciones.datos,
    registrarAcceso: registradorAdministrado(opciones.administracion),
    datosGlobales,
    ...(obtenerDatosGlobales ? { obtenerDatosGlobales } : {}),
    ...(obtenerPaquete ? { obtenerPaquete } : {}),
    firmador: await crearFirmador(seguridad.secretoFirma, undefined, undefined, {
      uso: 'estimaciones',
      anterior: seguridad.secretoFirmaAnterior,
    }),
    politica: opciones.politicaReferencias ?? 'ocupacion',
    oferta: opciones.oferta ?? OFERTA_POR_DEFECTO,
    motorDeCursos: puertaDe(opciones),
    caminoAMano: opciones.caminoAMano ?? CAMINO_A_MANO_POR_DEFECTO,
    origenesPermitidos: opciones.origenesPermitidos,
    limitadores: limitadoresDe(seguridad.limitadores),
    ipDeCloudflare: seguridad.ipDeCloudflare ?? false,
    mcp: await servidorMcpDe(agentes),
    a2a: servidorDeAgentesDe(agentes.a2a),
    socios: socios
      ? await crearServidorDeSocios(socios, {
          secreto: seguridad.secretoFirma,
          anterior: seguridad.secretoFirmaAnterior,
        })
      : null,
  };
}

async function capacidadesAdministradas(
  contexto: ContextoApi,
  opciones: OpcionesApi,
): Promise<CapacidadesAdministradas> {
  if (!opciones.administracion) {
    return contexto;
  }
  const { seguridad = {}, agentes = {}, administracion } = opciones;
  return {
    mcp: contexto.mcp ?? (await servidorMcpDe({ ...agentes, mcp: true })),
    a2a: contexto.a2a ?? servidorDeAgentesDe(true),
    socios:
      contexto.socios ??
      (administracion.socios
        ? await crearServidorDeSocios(administracion.socios, {
            secreto: seguridad.secretoFirma,
            anterior: seguridad.secretoFirmaAnterior,
          })
        : null),
  };
}
export async function crearApi(opciones: OpcionesApi): Promise<ResponderApi> {
  exigirOpcionesApi(opciones);
  if (opciones.buscadorAlCrear !== false) {
    prepararBuscador(opciones.datos);
  }
  const contexto = await crearContexto(opciones);
  const capacidades = await capacidadesAdministradas(contexto, opciones);
  const plazoMs = opciones.plazoMs ?? PLAZO_PETICION_MS;
  const rutas = rutasConElMotor(contexto.motorDeCursos);

  return async function manejar(
    peticion: Request,
    controlesCapturados?: DisponibilidadConectividad,
  ): Promise<Response> {
    let respuesta: Response;
    let enCurso = peticion;
    let contextoActual = contexto;
    try {
      respuesta = await dentroDelPlazo(
        async (senal) => {
          enCurso = clonarPeticionConSenal(peticion, senal);
          const camino = caminoDeLaRuta(new URL(enCurso.url).pathname);
          const controles =
            controlesCapturados === undefined
              ? await capturarDisponibilidad(opciones.administracion, contexto, senal)
              : controlesCapturados;
          if (camino === RUTA_ESTADO_CONECTIVIDAD) {
            return responderEstadoConectividad(contexto.origenesPermitidos, enCurso, controles);
          }
          if (opciones.administracion) {
            contextoActual = proyectarControles(contexto, controles, capacidades);
          }
          const denegacion = problemaDeControles(controles, camino);
          if (denegacion) {
            return responderProblema(contextoActual, enCurso, denegacion);
          }
          return encaminar(contextoActual, enCurso, rutas);
        },
        plazoMs,
        peticion.signal,
      );
    } catch (error) {
      respuesta = responderError(contexto, peticion, error);
    }
    if (opciones.administracion) {
      respuesta.headers.set('cache-control', 'no-store');
    }
    return respuesta;
  };
}
