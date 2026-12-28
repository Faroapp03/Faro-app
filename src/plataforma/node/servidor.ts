import { createReadStream, existsSync, readFileSync, realpathSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { Readable } from 'node:stream';
import { RUTA_ACTIVACION } from '../../administracion/activacion-http.ts';
import { RUTA_INICIO_ACTUALIZACION } from '../../administracion/inicio-actualizacion.ts';
import { RUTA_RESULTADO_ACTUALIZACION } from '../../administracion/resultado-actualizacion.ts';
import { RUTA_A2A, RUTA_TARJETA } from '../../api/a2a/tarjeta.ts';
import { caminoDeLaRuta, problemaSinRuta } from '../../api/api.ts';
import { capturarControles } from '../../api/controles-administrativos.ts';
import { registrarErrorOperativo, SolicitudInvalida } from '../../api/errores.ts';
import {
  CABECERA_PETICION,
  type RespuestaDeError,
  registrarErrorInterno,
  respuestaDeError,
  TIPO_PROBLEMA,
} from '../../api/http.ts';
import { RUTA_MCP } from '../../api/mcp/servidor-mcp.ts';
import { esDescubrimientoOAuth } from '../../api/socios/descubrimiento-oauth.ts';
import { RUTA_ACTIVAR_INVITACION, RUTA_CONSULTAR_INVITACION } from '../../api/socios/metadatos.ts';
import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { ARCHIVO_EXCLUSIONES_WEB, exclusionesDeArchivos } from '../../comun/exclusiones-de-archivos.ts';
import { crearEntradasNode } from '../../encuesta/entrada-node.ts';
import {
  type AdministracionMontada,
  esRutaAdministrativa,
  esRutaApiAdministrada,
  esRutaMantenimiento,
} from '../administracion.ts';
import {
  type CabecerasDeLaWeb,
  cabecerasDeLaWeb,
  POLITICA_DE_LA_API,
  PORTADA,
  RUTA_CATALOGO_DE_APIS,
  RUTA_DE_AVISOS,
  tipoPropioDe,
} from '../cabeceras-web.ts';
import { respuestaDelCatalogo } from '../catalogo-de-apis.ts';
import { esDescripcionDeConectividad, respuestaDeDescripcion } from '../descripcion-conectividad.ts';
import { PAGINA_NO_EXISTE } from '../pagina-no-existe.ts';
import { archivoDelPaquetePublicado, CACHE_DEL_PAQUETE } from '../paquete-publicado.ts';
import { crearPuntoDeAvisos } from '../punto-de-avisos.ts';
import { type DatosDeSeguridad, datosDeSeguridad, RUTA_SECURITY_TXT, textoDeSecurityTxt } from '../seguridad-txt.ts';
import { type CarpetaExacta, esArchivoExacto } from './archivo-exacto.ts';
import { servirCapacidadesPanel } from './capacidades-panel.ts';
import { type DeLaWeb, enviarArchivo, responderTexto } from './envio-de-archivos.ts';
import { servirSinPortal } from './estado-del-portal.ts';
import { enviarPaginaNoExiste, recibeLaPaginaNoExiste } from './pagina-no-existe.ts';
import { paqueteParaPublicar } from './paquete-publicado.ts';
import { materializarRespuesta } from './respuesta-http.ts';
import { esRutaDeSecciones, respuestaWebSegunSecciones } from './secciones-v3.ts';

const TIPOS: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
};
const CACHE_DE_LA_WEB = 'no-cache';
const CACHE_DE_UN_PROBLEMA = 'no-store';
const BASE_DE_RUTAS = 'http://local';
const METODO_QUE_FETCH_PROHIBE = 'TRACE';

const PUERTO_HTTP = 80;

export interface OpcionesServidor {
  api: (peticion: Request) => Promise<Response>;
  plazoMs?: number;
  administracion?: AdministracionMontada;
  archivoAutoridadSecciones?: string;
  web: string;
  paquete?: string;
  puerto: number;
  anfitrion: string;
  seguridad?: DatosDeSeguridad | null;
  huellaMapaModulos?: string;
}

type PedidoDelPaquete = Readonly<{ huella: string; archivo: string }>;

interface Servido extends OpcionesServidor {
  readonly cabeceras: CabecerasDeLaWeb;
}

function exclusionesDe(web: string): RegExp[] {
  const ruta = join(web, ARCHIVO_EXCLUSIONES_WEB);
  if (!existsSync(ruta)) {
    return [];
  }
  return exclusionesDeArchivos(readFileSync(ruta, 'utf8'));
}

function destinoDe(req: IncomingMessage): URL | null {
  const destino = req.url ?? '/';
  try {
    return destino.startsWith('/') ? new URL(`${BASE_DE_RUTAS}${destino}`) : new URL(destino);
  } catch {
    return null;
  }
}

function decodificarRuta(ruta: string): string | null {
  try {
    return decodeURIComponent(ruta);
  } catch {
    return null;
  }
}

interface Web extends CarpetaExacta {
  excluidos: RegExp[];
  cabeceras: CabecerasDeLaWeb;
}

function servirArchivo(web: Web, ruta: string, res: ServerResponse): void {
  const decodificada = decodificarRuta(ruta);
  if (decodificada === null) {
    responderTexto(res, ESTADO_HTTP.solicitudIncorrecta, 'Petición mal formada', web.cabeceras.web);
    return;
  }
  const relativa = normalize(decodificada).replace(/^[/\\]+/, '');
  const archivo = join(web.carpeta, relativa);
  const dentro = archivo.startsWith(web.carpeta.endsWith(sep) ? web.carpeta : web.carpeta + sep);
  const rutaWeb = relativa.split(sep).join('/');
  const excluido = web.excluidos.some((patron) => patron.test(rutaWeb));
  let exacto: boolean;
  try {
    exacto = dentro && !excluido && esArchivoExacto(web, relativa);
  } catch {
    responderTexto(res, ESTADO_HTTP.errorInterno, 'Error interno', web.cabeceras.web);
    return;
  }
  const publicada = `/${rutaWeb}`;
  if (recibeLaPaginaNoExiste(res.req, publicada, exacto)) {
    enviarPaginaNoExiste(web, res);
    return;
  }
  if (!exacto || publicada === PAGINA_NO_EXISTE) {
    responderTexto(res, ESTADO_HTTP.noEncontrado, 'No encontrado', web.cabeceras.web);
    return;
  }
  enviarArchivo(
    archivo,
    {
      'cache-control': CACHE_DE_LA_WEB,
      ...(publicada === '/inicio.html' ? { 'x-faro-portal': 'publico' } : {}),
      ...web.cabeceras.paraRuta(publicada),
      'content-type': tipoPropioDe(publicada) ?? TIPOS[extname(archivo)] ?? 'application/octet-stream',
    },
    res,
    web.cabeceras.web,
  );
}

async function servirWebConSecciones(opciones: Servido, web: Web, destino: URL, { req, res }: Recibida): Promise<void> {
  const cancelacion = new AbortController();
  const retirar = () => cancelacion.abort();
  req.once('aborted', retirar);
  res.once('close', retirar);
  try {
    const respuesta = await respuestaWebSegunSecciones(
      destino.pathname,
      { method: req.method ?? 'GET', signal: cancelacion.signal },
      opciones,
    );
    if (res.destroyed || cancelacion.signal.aborted) {
      return;
    }
    if (!respuesta) {
      servirArchivo(web, destino.pathname, res);
      return;
    }
    res.writeHead(respuesta.status, { ...opciones.cabeceras.web, ...Object.fromEntries(respuesta.headers) });
    res.end(await materializarRespuesta(respuesta, cancelacion.signal));
  } finally {
    req.off('aborted', retirar);
    res.off('close', retirar);
    cancelacion.abort();
  }
}

function servirWebPublica(opciones: Servido, web: Web, destino: URL, peticion: Recibida): void {
  if (esRutaDeSecciones(destino)) {
    servirWebConSecciones(opciones, web, destino, peticion).catch((error: unknown) =>
      responderFalloInterno(destino, peticion.req, peticion.res, error),
    );
    return;
  }
  servirArchivo(web, destino.pathname, peticion.res);
}

function servirPaquete(carpeta: string, pedido: PedidoDelPaquete, res: ServerResponse, deLaWeb: DeLaWeb): void {
  const { version, archivos } = paqueteParaPublicar(carpeta);
  if (pedido.huella !== version || !archivos.includes(pedido.archivo)) {
    responderTexto(res, ESTADO_HTTP.noEncontrado, 'No encontrado', deLaWeb);
    return;
  }
  const paquete: CarpetaExacta = { carpeta, carpetaReal: realpathSync.native(carpeta) };
  if (!esArchivoExacto(paquete, pedido.archivo)) {
    responderTexto(res, ESTADO_HTTP.noEncontrado, 'No encontrado', deLaWeb);
    return;
  }
  enviarArchivo(
    join(carpeta, pedido.archivo),
    { ...deLaWeb, 'content-type': TIPOS['.json'], 'cache-control': CACHE_DEL_PAQUETE },
    res,
    deLaWeb,
  );
}

async function leerArchivoAdministrativo(carpeta: string, ruta: string, peticion: Request): Promise<Response> {
  const web: CarpetaExacta = { carpeta, carpetaReal: realpathSync.native(carpeta) };
  const relativa = ruta.slice(1);
  if (!esArchivoExacto(web, relativa)) {
    return new Response(null, { status: ESTADO_HTTP.noEncontrado });
  }
  const cuerpo = Readable.toWeb(
    createReadStream(join(carpeta, relativa), { signal: peticion.signal }),
  ) as ReadableStream;
  return new Response(cuerpo, { headers: { 'content-type': TIPOS[extname(relativa)] ?? 'application/octet-stream' } });
}

function cabecerasDeNode(req: IncomingMessage): Headers {
  const cabeceras = new Headers();
  for (const [nombre, valores] of Object.entries(req.headersDistinct)) {
    for (const valor of valores ?? []) {
      cabeceras.append(nombre, valor);
    }
  }
  return cabeceras;
}
function esRutaPrivada(camino: string): boolean {
  return esRutaAdministrativa(camino) || esRutaMantenimiento(camino);
}
function direccionDeLaApi(opciones: Servido, destino: URL, req: IncomingMessage): string {
  if (opciones.administracion && esRutaPrivada(destino.pathname)) {
    if (destino.username || destino.password) {
      throw new SolicitudInvalida('Petición mal formada');
    }
    const consulta = destino.search || (destino.href.includes('?') ? '?' : '');
    const fragmento = destino.hash || (destino.href.includes('#') ? '#' : '');
    return `${opciones.administracion.configuracion.origen}${destino.pathname}${consulta}${fragmento}`;
  }
  const autoridad = [RUTA_ACTIVAR_INVITACION, RUTA_CONSULTAR_INVITACION].includes(caminoDeLaRuta(destino.pathname))
    ? req.headers.host
    : `${opciones.anfitrion}:${puertoPropio(opciones, req)}`;
  return `http://${autoridad}${destino.pathname}${destino.search}`;
}
function receptorMantenimiento(opciones: Servido, camino: string) {
  if (camino === RUTA_ACTIVACION) {
    return opciones.administracion?.recibirActivacion;
  }
  if (camino === RUTA_RESULTADO_ACTUALIZACION) {
    return opciones.administracion?.recibirResultado;
  }
  if (camino === RUTA_INICIO_ACTUALIZACION) {
    return opciones.administracion?.recibirInicio;
  }
  return undefined;
}
async function proyectarDescripcionNode(opciones: Servido, peticion: Request): Promise<Response> {
  const controles = opciones.administracion
    ? await capturarControles(opciones.administracion, peticion.signal)
    : 'apagado-sin-administracion';
  return respuestaDeDescripcion(
    peticion,
    controles,
    (ruta, signal) =>
      leerArchivoAdministrativo(
        opciones.web,
        ruta,
        new Request(new URL(ruta, peticion.url), { method: 'GET', signal }),
      ),
    {
      diagnosticar: (error) => registrarErrorOperativo('descripcion-conectividad', error),
      ...(opciones.plazoMs !== undefined ? { plazoMs: opciones.plazoMs } : {}),
    },
  );
}
function responderPeticion(opciones: Servido, peticion: Request): Promise<Response> {
  const camino = new URL(peticion.url).pathname;
  if (esDescripcionDeConectividad(camino)) {
    return proyectarDescripcionNode(opciones, peticion);
  }
  if (esRutaMantenimiento(camino)) {
    const recibir = receptorMantenimiento(opciones, camino);
    return (
      recibir?.(peticion) ??
      Promise.resolve(
        new Response(null, { status: ESTADO_HTTP.noEncontrado, headers: { 'cache-control': 'no-store' } }),
      )
    );
  }
  if (esRutaAdministrativa(camino)) {
    const administracion = opciones.administracion;
    const responder = camino.startsWith('/administracion/api/')
      ? administracion?.responder
      : administracion &&
        ((peticion: Request) =>
          administracion.responderRecurso(peticion, (ruta, solicitud) =>
            leerArchivoAdministrativo(opciones.web, ruta, solicitud),
          ));
    return (
      responder?.(peticion) ??
      Promise.resolve(
        new Response(null, { status: ESTADO_HTTP.noEncontrado, headers: { 'cache-control': 'no-store' } }),
      )
    );
  }
  if (opciones.administracion && camino === RUTA_CATALOGO_DE_APIS) {
    return opciones.administracion.catalogo(peticion);
  }
  return opciones.api(peticion);
}

function cuerpoAislado(destino: URL, req: IncomingMessage, conCuerpo: boolean): Readable | undefined {
  if (!conCuerpo || (destino.pathname !== RUTA_DE_AVISOS && !esRutaMantenimiento(destino.pathname))) {
    return undefined;
  }
  return Readable.from(req.iterator({ destroyOnReturn: false }), { objectMode: false });
}
function cerrarConexionPendiente(req: IncomingMessage, res: ServerResponse, cuerpo?: Readable): void {
  if (cuerpo && !req.complete) {
    res.shouldKeepAlive = false;
    res.setHeader('connection', 'close');
  }
}

async function servirApi(opciones: Servido, destino: URL, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const cancelacion = new AbortController();
  const conCuerpo = req.method !== 'GET' && req.method !== 'HEAD';
  const cuerpoProtegido = cuerpoAislado(destino, req, conCuerpo);
  const retirar = () => {
    if (!res.writableEnded) {
      cancelacion.abort();
    }
  };
  req.once('aborted', retirar);
  res.once('close', retirar);
  try {
    const inicio: RequestInit & { duplex?: 'half' } = {
      method: req.method ?? 'GET',
      headers: cabecerasDeNode(req),
      signal: cancelacion.signal,
      ...(conCuerpo ? { body: Readable.toWeb(cuerpoProtegido ?? req) as ReadableStream, duplex: 'half' } : {}),
    };
    const peticion = new Request(direccionDeLaApi(opciones, destino, req), inicio);
    const respuesta = await responderPeticion(opciones, peticion);
    cerrarConexionPendiente(req, res, cuerpoProtegido);
    if (res.destroyed) {
      await respuesta.body?.cancel();
      return;
    }
    const deA2a = destino.pathname === RUTA_A2A || destino.pathname === RUTA_TARJETA;
    const propias = Object.fromEntries(respuesta.headers);
    res.writeHead(
      respuesta.status,
      deA2a
        ? { ...opciones.cabeceras.web, ...propias }
        : {
            ...propias,
            'content-security-policy':
              esRutaAdministrativa(destino.pathname) && !destino.pathname.startsWith('/administracion/api/')
                ? (respuesta.headers.get('content-security-policy') ?? POLITICA_DE_LA_API)
                : POLITICA_DE_LA_API,
            'x-content-type-options': 'nosniff',
          },
    );
    res.end(await materializarRespuesta(respuesta, cancelacion.signal));
  } finally {
    cuerpoProtegido?.destroy();
    req.off('aborted', retirar);
    res.off('close', retirar);
  }
}

function responderFalloInterno(destino: URL, req: IncomingMessage, res: ServerResponse, error: unknown): void {
  if (res.destroyed) {
    return;
  }
  const respuesta = respuestaDeError(error);
  const rastro = { headers: new Headers(), method: req.method ?? 'GET', url: `${BASE_DE_RUTAS}${destino.pathname}` };
  const id = respuesta.estado === ESTADO_HTTP.errorInterno ? registrarErrorInterno(rastro, error) : null;
  if (res.headersSent) {
    res.end();
    return;
  }
  escribirProblema(res, respuesta, id === null ? {} : { [CABECERA_PETICION]: id });
}

function escribirProblema(res: ServerResponse, respuesta: RespuestaDeError, extra: Record<string, string> = {}): void {
  res.writeHead(respuesta.estado, {
    ...respuesta.cabeceras,
    'content-type': `${TIPO_PROBLEMA}; charset=utf-8`,
    'cache-control': CACHE_DE_UN_PROBLEMA,
    'content-security-policy': POLITICA_DE_LA_API,
    'x-content-type-options': 'nosniff',
    ...extra,
  });
  res.end(JSON.stringify(respuesta.cuerpo));
}

function atenderApi(opciones: Servido, destino: URL, req: IncomingMessage, res: ServerResponse): void {
  if (req.method === METODO_QUE_FETCH_PROHIBE) {
    escribirProblema(res, problemaSinRuta(caminoDeLaRuta(destino.pathname)));
    return;
  }
  servirApi(opciones, destino, req, res).catch((error: unknown) => responderFalloInterno(destino, req, res, error));
}

function vaALaApi(opciones: Servido, ruta: string): boolean {
  return (
    (opciones.administracion !== undefined && esRutaApiAdministrada(ruta)) ||
    esDescripcionDeConectividad(ruta) ||
    ruta.startsWith('/api/') ||
    esDescubrimientoOAuth(ruta) ||
    ruta === RUTA_MCP ||
    ruta === RUTA_A2A ||
    ruta === RUTA_TARJETA
  );
}

function servidoDelPaquete(opciones: Servido, ruta: string, res: ServerResponse): boolean {
  const carpeta = opciones.paquete;
  if (!carpeta) {
    return false;
  }
  const pedido = archivoDelPaquetePublicado(ruta);
  if (!pedido) {
    return false;
  }
  servirPaquete(carpeta, pedido, res, opciones.cabeceras.web);
  return true;
}

function servirSecurityTxt(
  opciones: Servido,
  seguridad: DatosDeSeguridad | null,
  req: IncomingMessage,
  res: ServerResponse,
): void {
  if (!seguridad) {
    res.writeHead(ESTADO_HTTP.noEncontrado, { ...opciones.cabeceras.web, 'cache-control': 'no-store' });
    res.end();
    return;
  }
  res.writeHead(ESTADO_HTTP.correcto, {
    ...opciones.cabeceras.web,
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': CACHE_DE_LA_WEB,
  });
  res.end(textoDeSecurityTxt(seguridad, origenPropio(opciones, req)));
}

function puertoPropio(opciones: Servido, req: IncomingMessage): number {
  return req.socket.localPort ?? opciones.puerto;
}

function origenPropio(opciones: Servido, req: IncomingMessage): string {
  return `http://${opciones.anfitrion}:${puertoPropio(opciones, req)}`;
}

async function servirCatalogo(opciones: Servido, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const respuesta = respuestaDelCatalogo(req.method ?? 'GET', origenPropio(opciones, req));
  res.writeHead(respuesta.status, { ...opciones.cabeceras.web, ...Object.fromEntries(respuesta.headers) });
  res.end(Buffer.from(await respuesta.arrayBuffer()));
}

function dirigidaAEsteServidor(opciones: Servido, req: IncomingMessage): boolean {
  const pedido = req.headers.host?.toLowerCase();
  if (!pedido) {
    return false;
  }
  const puerto = puertoPropio(opciones, req);
  const nombres = [opciones.anfitrion.toLowerCase(), '127.0.0.1', 'localhost', '[::1]'];
  return nombres.some((nombre) => pedido === `${nombre}:${puerto}` || (puerto === PUERTO_HTTP && pedido === nombre));
}

function destinoAdmitido(opciones: Servido, req: IncomingMessage, res: ServerResponse): URL | null {
  if (!dirigidaAEsteServidor(opciones, req)) {
    responderTexto(res, ESTADO_HTTP.anfitrionNoAtendido, 'Anfitrión no admitido', opciones.cabeceras.web);
    return null;
  }
  const destino = destinoDe(req);
  if (!destino) {
    responderTexto(res, ESTADO_HTTP.solicitudIncorrecta, 'Petición mal formada', opciones.cabeceras.web);
  }
  return destino;
}

interface Propias {
  seguridad: DatosDeSeguridad | null;
}

interface Recibida {
  req: IncomingMessage;
  res: ServerResponse;
}

function servidaPorElServidor(opciones: Servido, propias: Propias, destino: URL, peticion: Recibida): boolean {
  const { req, res } = peticion;
  switch (destino.pathname) {
    case '/':
      res.writeHead(ESTADO_HTTP.encontradoEnOtraDireccion, { ...opciones.cabeceras.web, location: PORTADA });
      res.end();
      return true;
    case RUTA_SECURITY_TXT:
      servirSecurityTxt(opciones, propias.seguridad, req, res);
      return true;
    case '/modo-recorrido.json': {
      const permitido = req.method === 'GET' || req.method === 'HEAD';
      res.writeHead(permitido ? ESTADO_HTTP.correcto : ESTADO_HTTP.metodoNoAdmitido, {
        ...opciones.cabeceras.web,
        'cache-control': 'no-store',
        'content-type': 'application/json; charset=utf-8',
        ...(permitido ? {} : { allow: 'GET, HEAD' }),
      });
      res.end(
        permitido && req.method === 'GET' ? JSON.stringify({ version: 1, revision: 0, modo: 'real' }) : undefined,
      );
      return true;
    }
    case '/capacidades-panel.json':
      return servirCapacidadesPanel(opciones.administracion, res);
    case RUTA_CATALOGO_DE_APIS:
      if (opciones.administracion) {
        atenderApi(opciones, destino, req, res);
        return true;
      }
      servirCatalogo(opciones, req, res).catch((error: unknown) => responderFalloInterno(destino, req, res, error));
      return true;
    default:
      return servirSinPortal(destino, peticion, opciones.cabeceras.web);
  }
}

export function crearServidor(pedidas: OpcionesServidor): Server {
  const opciones: Servido = {
    ...pedidas,
    cabeceras: cabecerasDeLaWeb(pedidas.huellaMapaModulos ?? ''),
  };
  const web: Web = {
    cabeceras: opciones.cabeceras,
    carpeta: opciones.web,
    carpetaReal: existsSync(opciones.web) ? realpathSync.native(opciones.web) : opciones.web,
    excluidos: exclusionesDe(opciones.web),
  };
  const propias: Propias = {
    seguridad: opciones.seguridad ?? datosDeSeguridad({}),
  };
  const conAvisos: Servido = { ...opciones, api: crearPuntoDeAvisos() };
  const puntosPropios = new Map<string, Servido>([
    [RUTA_DE_AVISOS, conAvisos],
    ...crearEntradasNode(opciones.administracion).map(([ruta, api]) => [ruta, { ...opciones, api }] as const),
  ]);
  const atender = (destino: URL, req: IncomingMessage, res: ServerResponse): void => {
    if (esRutaPrivada(destino.pathname)) {
      atenderApi(opciones, destino, req, res);
      return;
    }
    if (servidaPorElServidor(opciones, propias, destino, { req, res })) {
      return;
    }
    if (servidoDelPaquete(opciones, destino.pathname, res)) {
      return;
    }
    const propio = puntosPropios.get(destino.pathname);
    if (!propio && !vaALaApi(opciones, destino.pathname)) {
      servirWebPublica(opciones, web, destino, { req, res });
      return;
    }
    atenderApi(propio ?? opciones, destino, req, res);
  };
  return createServer((req, res) => {
    const destino = destinoAdmitido(opciones, req, res);
    if (!destino) {
      return;
    }
    try {
      atender(destino, req, res);
    } catch (error) {
      responderFalloInterno(destino, req, res, error);
    }
  });
}
