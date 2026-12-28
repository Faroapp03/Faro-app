import { descripcionDeLaOferta } from '../../../compartido/contratos/oferta-de-formacion.ts';
import type { PuertoComprobacionReserva } from '../../administracion/comprobacion-reserva.ts';
import type { EnSegundoPlano } from '../../administracion/inicio-actualizacion.ts';
import type { PuertoComprobacionPuente } from '../../administracion/puente-codigo.ts';
import { RUTA_A2A, RUTA_TARJETA } from '../../api/a2a/tarjeta.ts';
import { caminoDeLaRuta, crearApi, type ResponderApi } from '../../api/api.ts';
import {
  capturarControles,
  type DisponibilidadConectividad,
  dependeDeLosControles,
  problemaDeControles,
} from '../../api/controles-administrativos.ts';
import { registrarErrorOperativo, respuestaDeError } from '../../api/errores.ts';
import { RUTA_ESTADO_CONECTIVIDAD, responderEstadoConectividad } from '../../api/estado-conectividad.ts';
import { problema, respuestaConProblema, respuestaDeProblema } from '../../api/http.ts';
import { RUTA_MCP } from '../../api/mcp/servidor-mcp.ts';
import { plazoDelEntorno } from '../../api/plazo.ts';
import { esDescubrimientoOAuth } from '../../api/socios/descubrimiento-oauth.ts';
import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { listaDeComas } from '../../comun/texto.ts';
import { descripcionDelCaminoAMano } from '../../dominio/camino-a-mano.ts';
import type { Datos } from '../../dominio/tipos-paquete.ts';
import { crearLimitadores } from '../../seguridad/limitador.ts';
import type { EspacioAccesoPublicoDurable } from '../acceso-publico/durable.ts';
import { esRutaAdministrativa, esRutaApiAdministrada, esRutaMantenimiento } from '../administracion.ts';
import {
  conCabecerasDeLaApi,
  conCabecerasWeb,
  PORTADA,
  RUTA_CATALOGO_DE_APIS,
  RUTA_DE_AVISOS,
  tipoPropioDe,
} from '../cabeceras-web.ts';
import { respuestaDelCatalogo } from '../catalogo-de-apis.ts';
import { mismasVariables, type OpcionesDelEntorno, opcionesDelEntorno } from '../configuracion.ts';
import { datosGlobalesAlConsultar } from '../datos-globales.ts';
import { esDescripcionDeConectividad, respuestaDeDescripcion } from '../descripcion-conectividad.ts';
import { respuestaSinPortalEn } from '../estado-del-portal.ts';
import { archivoDelPaquetePublicado, CACHE_DEL_PAQUETE } from '../paquete-publicado.ts';
import { crearPuntoDeAvisos } from '../punto-de-avisos.ts';
import {
  comprobarSeccionWeb,
  esPaginaEncuestaAbierta,
  RUTA_SECCIONES,
  respuestaDeSecciones,
} from '../secciones-web.ts';
import { datosDeSeguridad, RUTA_SECURITY_TXT, respuestaDeSecurityTxt } from '../seguridad-txt.ts';
import { variablesDelServicio } from '../variables-del-servicio.ts';
import { type Cerrojo, cerrojoDelEntorno } from './cerrojo-access.ts';
import { respuestaDeRutaCanonica } from './dominio-canonico.ts';
import { PAQUETE_DE_FUENTES, PRINCIPAL } from './manifiesto-activos.ts';
import { responderMantenimiento } from './mantenimiento-worker.ts';
import { esDireccionInexistente, respuestaNoExiste } from './pagina-no-existe.ts';
import {
  catalogoAdministrado,
  mantenimientoDelEntorno,
  modoAdministrado,
  panelDelEntorno,
  problemaNoConfigurado,
  responderNamespaceAdministrativo,
  variablesDeTexto,
} from './panel-del-worker.ts';
import { crearCargadorDePaquete, type EstadoDeCarga, esRutaDePaqueteInterno } from './paquete-en-activos.ts';
import { datosQueSeLeenAlUsarlos } from './paquete-perezoso.ts';
import { atenderEventoProgramado, type EventoProgramadoWorker } from './programada-worker.ts';
import { crearPuertaDeCursosCloudflare, type EnlaceDeCursos } from './puerta-cursos.ts';
import { lectorSeccionesDelEntorno, respuestaSeccionesV3 } from './secciones-v3.ts';

export { AccesoPublicoDurable } from '../acceso-publico/durable.ts';

export interface Entorno extends Record<string, unknown> {
  ASSETS: { fetch(peticion: Request): Promise<Response> };
  REGISTRO_SOCIOS?: EspacioAccesoPublicoDurable;
  OBTENER_PAQUETE?: (senal?: AbortSignal) => Promise<Datos>;
  POLITICA_DIRECTA_EN_CALCULO?: boolean;
  CF_VERSION_METADATA?: unknown;
  COMPROBAR_RESERVA?: PuertoComprobacionReserva;
  COMPROBAR_PUENTE?: PuertoComprobacionPuente;
  CURSOS?: EnlaceDeCursos;
}

interface ApiDelEntorno {
  responder: ResponderApi;
  cerrojo: Cerrojo | null;
}

interface InstanciaApi {
  assets: Entorno['ASSETS'];
  obtenerPaquete?: Entorno['OBTENER_PAQUETE'];
  variables: Record<string, string>;
  registroSocios: EspacioAccesoPublicoDurable | undefined;
  cursos: EnlaceDeCursos | undefined;
  api: Promise<ApiDelEntorno>;
}
let apiActiva: InstanciaApi | null = null;
let apiEnCreacion: InstanciaApi | null = null;
const recibirAvisos = crearPuntoDeAvisos();

async function recursoPublico(env: Entorno, peticion: Request, url: URL): Promise<Response> {
  const lector = lectorSeccionesDelEntorno(modoAdministrado(env), env.REGISTRO_SOCIOS, async () =>
    (await panelDelEntorno(env)).obtenerPanel(),
  );
  if (url.pathname === '/secciones-v3.json') {
    const preparar = async () => (modoAdministrado(env) ? (await panelDelEntorno(env)).obtenerPanel() : undefined);
    return conCabecerasWeb(await respuestaSeccionesV3(peticion, env.REGISTRO_SOCIOS, preparar, !modoAdministrado(env)));
  }
  if (url.pathname === RUTA_SECCIONES) {
    return conCabecerasWeb(await respuestaDeSecciones(peticion, lector));
  }
  const cierre = esPaginaEncuestaAbierta(url)
    ? undefined
    : await comprobarSeccionWeb(url.pathname, peticion.signal, lector);
  if (cierre) {
    return conCabecerasWeb(cierre);
  }
  const archivo = await env.ASSETS.fetch(peticion);
  if (esDireccionInexistente(peticion, url.pathname, archivo)) {
    return respuestaNoExiste(peticion, env.ASSETS);
  }
  const respuesta = conCabecerasWeb(archivo, url.pathname);
  if (respuesta.ok && url.pathname === '/inicio.html') {
    respuesta.headers.set('x-faro-portal', 'publico');
  }
  if (respuesta.ok && archivoDelPaquetePublicado(url.pathname)) {
    respuesta.headers.set('cache-control', CACHE_DEL_PAQUETE);
  }
  const tipo = tipoPropioDe(url.pathname);
  if (respuesta.ok && tipo) {
    respuesta.headers.set('content-type', tipo);
  }
  return respuesta;
}

interface LoExigido {
  cerrojo: Cerrojo | null;
}

function loExigido(variables: Record<string, string>): LoExigido {
  if (!variables.FARO_SECRETO_FIRMA) {
    throw new Error('Falta el secreto FARO_SECRETO_FIRMA: configúralo con `wrangler secret put`');
  }
  return { cerrojo: cerrojoDelEntorno(variables) };
}

function opcionesDichasEnElRegistro(variables: Record<string, string>): OpcionesDelEntorno {
  const opciones = opcionesDelEntorno(variables);
  console.log(`Oferta del informe: ${descripcionDeLaOferta(opciones.oferta)}`);
  console.log(`Camino a mano: ${descripcionDelCaminoAMano(opciones.caminoAMano)}`);
  if (opciones.agentes.mcp) {
    console.log(`MCP: respuestas ${opciones.agentes.clavesFirmaMcp ? 'firmadas' : 'sin firmar'}`);
  }
  return opciones;
}

async function crearApiDelEntorno(env: Entorno, originales: Record<string, string>, raiz: URL): Promise<ApiDelEntorno> {
  const { cerrojo } = loExigido(originales);
  const variables = variablesDelServicio(originales);
  const { seguridad, ...delEntorno } = opcionesDichasEnElRegistro(variables);
  const limitadores = crearLimitadores();
  const responder = await crearApi({
    ...delEntorno,
    datos: datosSinHidratar,
    obtenerPaquete: env.OBTENER_PAQUETE ?? leerPaqueteDesde(env.ASSETS, cargadorDePaquete),
    buscadorAlCrear: false,
    motorDeCursos: crearPuertaDeCursosCloudflare(env.CURSOS),
    obtenerDatosGlobales: datosGlobalesAlConsultar((peticion) => env.ASSETS.fetch(peticion), raiz),
    origenesPermitidos: listaDeComas(variables.FARO_ORIGENES),
    politicaReferencias: 'ampliada',
    seguridad: {
      ...seguridad,
      limitadores,
      ipDeCloudflare: true,
    },
  });
  return { responder, cerrojo };
}

async function crearApiAdministrada(
  env: Entorno,
  originales: Record<string, string>,
  raiz: URL,
): Promise<ApiDelEntorno> {
  const { cerrojo } = loExigido(originales);
  const montaje = await panelDelEntorno(env);
  const variables = variablesDelServicio(originales);
  const { seguridad, ...delEntorno } = opcionesDichasEnElRegistro(variables);
  const limitadores = crearLimitadores();
  const responder = await crearApi({
    ...delEntorno,
    buscadorAlCrear: false,
    agentes: { ...delEntorno.agentes, socios: montaje.socios },
    administracion: {
      leerControles: async (senal) => (await montaje.obtenerPanel()).leerControles(senal),
      registrarAcceso: async (uso) => (await montaje.obtenerPanel()).registrarAcceso(uso),
      socios: montaje.socios,
    },
    datos: datosSinHidratar,
    obtenerPaquete: env.OBTENER_PAQUETE ?? leerPaqueteDesde(env.ASSETS, cargadorDePaquete),
    motorDeCursos: crearPuertaDeCursosCloudflare(env.CURSOS),
    obtenerDatosGlobales: datosGlobalesAlConsultar((peticion) => env.ASSETS.fetch(peticion), raiz),
    politicaReferencias: 'ampliada',
    origenesPermitidos: listaDeComas(variables.FARO_ORIGENES),
    seguridad: {
      ...seguridad,
      ipDeCloudflare: true,
      limitadores,
    },
  });
  return { responder, cerrojo };
}

function respuestaNoConfigurado(peticion: Request, error: unknown): Response {
  registrarErrorOperativo('montaje-conectividad', error);
  return problemaNoConfigurado(peticion);
}

function respuestaSinAcceso(peticion: Request): Response {
  const rastro = peticion.headers.get('cf-ray');
  console.warn(JSON.stringify({ suceso: 'acceso denegado', ...(rastro ? { peticion: rastro } : {}) }));
  const sinAcceso = problema(
    ESTADO_HTTP.prohibido,
    'acceso',
    'Esta API solo atiende a quien entra por el acceso protegido.',
  );
  return respuestaConProblema(peticion, [], respuestaDeProblema(sinAcceso));
}

function mismaInstancia(instancia: InstanciaApi | null, variables: Record<string, string>, env: Entorno): boolean {
  return (
    instancia !== null &&
    instancia.assets === env.ASSETS &&
    instancia.obtenerPaquete === env.OBTENER_PAQUETE &&
    instancia.registroSocios === env.REGISTRO_SOCIOS &&
    instancia.cursos === env.CURSOS &&
    mismasVariables(instancia.variables, variables)
  );
}

function apiDelEntorno(env: Entorno, raiz: URL): Promise<ApiDelEntorno> {
  const variables = variablesDeTexto(env);
  if (mismaInstancia(apiActiva, variables, env) && apiActiva) {
    return apiActiva.api;
  }
  if (mismaInstancia(apiEnCreacion, variables, env) && apiEnCreacion) {
    return apiEnCreacion.api;
  }
  const candidata: InstanciaApi = {
    assets: env.ASSETS,
    obtenerPaquete: env.OBTENER_PAQUETE,
    variables,
    registroSocios: env.REGISTRO_SOCIOS,
    cursos: env.CURSOS,
    api: modoAdministrado(env) ? crearApiAdministrada(env, variables, raiz) : crearApiDelEntorno(env, variables, raiz),
  };
  apiEnCreacion = candidata;
  candidata.api = candidata.api.then(
    (api) => {
      if (apiEnCreacion === candidata) {
        apiActiva = candidata;
        apiEnCreacion = null;
      }
      return api;
    },
    (error: unknown) => {
      if (apiEnCreacion === candidata) {
        apiEnCreacion = null;
      }
      throw error;
    },
  );
  return candidata.api;
}

function esRutaA2a(url: URL): boolean {
  return url.pathname === RUTA_A2A || url.pathname === RUTA_TARJETA;
}

function aLaApi(url: URL, env: Entorno): boolean {
  return (
    (modoAdministrado(env) && esRutaApiAdministrada(url.pathname)) ||
    url.pathname.startsWith('/api/') ||
    esDescubrimientoOAuth(url.pathname) ||
    url.pathname === RUTA_MCP ||
    esRutaA2a(url)
  );
}

async function disponibilidadDelEntorno(
  env: Entorno,
  senal: AbortSignal,
  variables = variablesDeTexto(env),
): Promise<DisponibilidadConectividad> {
  if (modoAdministrado(env)) {
    return capturarControles(
      {
        leerControles: async (lectura) =>
          (await (await panelDelEntorno(env, variables)).obtenerPanel()).leerControles(lectura),
      },
      senal,
    );
  }
  try {
    opcionesDelEntorno(variablesDelServicio(variables));
    return 'apagado-sin-administracion';
  } catch (error) {
    registrarErrorOperativo('montaje-conectividad', error);
    return null;
  }
}
async function responderDescripcion(peticion: Request, env: Entorno): Promise<Response> {
  const controles = await disponibilidadDelEntorno(env, peticion.signal);
  return respuestaDeDescripcion(
    peticion,
    controles,
    (ruta, signal) => env.ASSETS.fetch(new Request(new URL(ruta, peticion.url), { method: 'GET', signal })),
    {
      diagnosticar: (error) => registrarErrorOperativo('descripcion-conectividad', error),
      plazoMs: plazoDelEntorno(variablesDeTexto(env)),
    },
  );
}

type CapturaDeControles = DisponibilidadConectividad | Response;
async function controlesAntesDeMontar(
  peticion: Request,
  camino: string,
  originales: Record<string, string>,
  leer: () => Promise<DisponibilidadConectividad>,
): Promise<CapturaDeControles> {
  const { cerrojo } = loExigido(originales);
  if (cerrojo && !(await cerrojo(peticion))) {
    return respuestaSinAcceso(peticion);
  }
  const controles = await leer();
  const denegacion = problemaDeControles(controles, camino);
  if (!denegacion) {
    return controles;
  }
  const origenes = listaDeComas(variablesDelServicio(originales).FARO_ORIGENES);
  const respuesta = respuestaConProblema(peticion, origenes, denegacion);
  respuesta.headers.set('cache-control', 'no-store');
  return respuesta;
}

type ApiParaLaPeticion = { readonly api: ApiDelEntorno; readonly controles: DisponibilidadConectividad | undefined };
async function apiOSustituta(peticion: Request, env: Entorno, url: URL): Promise<ApiParaLaPeticion | Response> {
  const camino = caminoDeLaRuta(url.pathname);
  let controles: DisponibilidadConectividad | undefined;
  if (!modoAdministrado(env)) {
    const denegacion = problemaDeControles(await disponibilidadDelEntorno(env, peticion.signal), url.pathname);
    if (denegacion) {
      return respuestaConProblema(peticion, [], denegacion);
    }
  } else if (dependeDeLosControles(camino)) {
    const originales = variablesDeTexto(env);
    const captura = await controlesAntesDeMontar(peticion, camino, originales, () =>
      env.POLITICA_DIRECTA_EN_CALCULO
        ? disponibilidadDeFachada(env, originales, peticion.signal)
        : disponibilidadDelEntorno(env, peticion.signal, originales),
    );
    if (captura instanceof Response) {
      return captura;
    }
    controles = captura;
  }
  return { api: await apiDelEntorno(env, new URL('/', url)), controles };
}

function disponibilidadDeFachada(env: Entorno, originales: Record<string, string>, signal: AbortSignal) {
  return capturarControles(
    { leerControles: async (senal) => (await panelDelEntorno(env, originales)).leerControlesDeFachada(senal) },
    signal,
  );
}

export async function denegacionDeCanal(
  peticion: Request,
  env: Entorno,
  url: URL,
  excluir: ReadonlySet<string>,
): Promise<Response | null> {
  const camino = caminoDeLaRuta(url.pathname);
  let denegacion: Response | null;
  try {
    const originales = variablesDeTexto(env, excluir);
    if (modoAdministrado(env)) {
      const comprobada = await controlesAntesDeMontar(peticion, camino, originales, () =>
        disponibilidadDeFachada(env, originales, peticion.signal),
      );
      denegacion = comprobada instanceof Response ? comprobada : null;
    } else {
      const problema = problemaDeControles(await disponibilidadDelEntorno(env, peticion.signal, originales), camino);
      denegacion = problema ? respuestaConProblema(peticion, [], problema) : null;
    }
  } catch (error) {
    denegacion = respuestaNoConfigurado(peticion, error);
  }
  return denegacion && cabecerasDeRutaApi(denegacion, url);
}

function cabecerasDeRutaApi(respuesta: Response, url: URL): Response {
  return esRutaA2a(url) ? conCabecerasWeb(respuesta) : conCabecerasDeLaApi(respuesta);
}

async function responderLaApi(peticion: Request, env: Entorno, url: URL): Promise<Response> {
  let preparada: ApiParaLaPeticion;
  try {
    if (url.pathname === RUTA_ESTADO_CONECTIVIDAD) {
      return responderEstadoConectividad([], peticion, await disponibilidadDelEntorno(env, peticion.signal));
    }
    const resultado = await apiOSustituta(peticion, env, url);
    if (resultado instanceof Response) {
      return resultado;
    }
    preparada = resultado;
  } catch (error) {
    if (url.pathname === RUTA_ESTADO_CONECTIVIDAD) {
      return respuestaConProblema(peticion, [], respuestaDeError(error));
    }
    return respuestaNoConfigurado(peticion, error);
  }
  const { api, controles } = preparada;
  if (controles === undefined && api.cerrojo && !(await api.cerrojo(peticion))) {
    return respuestaSinAcceso(peticion);
  }
  return api.responder(peticion, controles);
}

async function responderPeticion(peticion: Request, env: Entorno, segundo?: EnSegundoPlano): Promise<Response> {
  const url = new URL(peticion.url);
  if (esRutaDePaqueteInterno(url.pathname)) {
    return new Response(null, { status: 404 });
  }
  if (esRutaMantenimiento(url.pathname)) {
    return conCabecerasDeLaApi(await responderMantenimiento(peticion, mantenimientoDelEntorno(env), url, segundo));
  }
  const canonica = respuestaDeRutaCanonica(url);
  if (canonica) {
    return conCabecerasWeb(canonica);
  }
  if (esRutaAdministrativa(url.pathname)) {
    return responderNamespaceAdministrativo(peticion, env, url);
  }
  if (url.pathname === '/') {
    return conCabecerasWeb(Response.redirect(new URL(PORTADA, url), ESTADO_HTTP.encontradoEnOtraDireccion));
  }
  if (url.pathname === RUTA_SECURITY_TXT) {
    return conCabecerasWeb(respuestaDeSecurityTxt(datosDeSeguridad(variablesDeTexto(env)), url.origin));
  }
  if (url.pathname === RUTA_CATALOGO_DE_APIS) {
    if (modoAdministrado(env)) {
      return conCabecerasWeb(await catalogoAdministrado(peticion, env));
    }
    return conCabecerasWeb(respuestaDelCatalogo(peticion.method, url.origin));
  }
  if (url.pathname === RUTA_DE_AVISOS) {
    return conCabecerasDeLaApi(await recibirAvisos(peticion));
  }
  if (esDescripcionDeConectividad(url.pathname)) {
    return conCabecerasWeb(await responderDescripcion(peticion, env), url.pathname);
  }
  if (!aLaApi(url, env)) {
    return recursoPublico(env, peticion, url);
  }
  const respuesta = await responderLaApi(peticion, env, url);
  return cabecerasDeRutaApi(respuesta, url);
}

export default {
  async scheduled(evento: EventoProgramadoWorker, env: Entorno): Promise<void> {
    await atenderEventoProgramado(evento, variablesDeTexto(env), {
      obtenerPanel: async () => (await panelDelEntorno(env)).obtenerPanel(),
      prepararAviso: async () => {
        const montaje = await panelDelEntorno(env);
        await montaje.obtenerPanel();
        return montaje.avisarVigilante;
      },
    });
  },
  async fetch(peticion: Request, env: Entorno, contexto?: { waitUntil: EnSegundoPlano }): Promise<Response> {
    const sinPortal = respuestaSinPortalEn(new URL(peticion.url), peticion.method);
    const segundo = contexto && ((tarea: Promise<unknown>) => contexto.waitUntil(tarea));
    return sinPortal ? conCabecerasWeb(sinPortal) : responderPeticion(peticion, env, segundo);
  },
};

const cargadorDePaquete = crearCargadorDePaquete(PRINCIPAL, datosQueSeLeenAlUsarlos);
const datosSinHidratar = {} as Datos;
function leerPaqueteDesde(assets: Entorno['ASSETS'], cargador: typeof cargadorDePaquete) {
  return async (senal?: AbortSignal) =>
    PAQUETE_DE_FUENTES ?? cargador.obtener((solicitud) => assets.fetch(solicitud), senal);
}
export function crearLectorDePaquete(assets: Entorno['ASSETS'], estado: EstadoDeCarga) {
  return leerPaqueteDesde(assets, crearCargadorDePaquete(PRINCIPAL, datosQueSeLeenAlUsarlos, estado));
}
