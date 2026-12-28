import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Agent, createServer, request as pedirHttp } from 'node:http';
import { createSecureServer } from 'node:http2';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { IDENTIDAD_WEB } from '../../src/comun/identidad-web.ts';
import { adaptarSolicitud } from './fixture.ts';

const comprimirBrotli = promisify(brotliCompress);
const comprimirGzip = promisify(gzip);
const MS_POR_SEGUNDO = 1000;
const CALIDAD_BROTLI = 5;
const NIVEL_GZIP = 6;
export const COMPRIMIBLE = /^(?:text\/|application\/(?:json|javascript|manifest\+json|xml)|image\/svg\+xml)/u;
export const TROZO = 16_384;
const SONDEO_DE_CALMA_MS = 250;
const DE_CONEXION = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'te']);
const TLS = {
  cert: readFileSync(new URL('./tls-sintetico.pem', import.meta.url)),
  key: readFileSync(new URL('./tls-clave-sintetica.pem', import.meta.url)),
};

export const ahora = () => performance.timeOrigin + performance.now();
const esperar = (ms) => new Promise((ok) => setTimeout(ok, Math.max(0, ms)));

const comprimidos = new Map();

export function comprimir(cuerpo, codificacion, huella = createHash('sha256').update(cuerpo).digest('hex')) {
  const clave = `${codificacion}:${huella}`;
  if (!comprimidos.has(clave)) {
    const brotli = {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: CALIDAD_BROTLI,
        [constants.BROTLI_PARAM_SIZE_HINT]: cuerpo.length,
      },
    };
    comprimidos.set(
      clave,
      codificacion === 'br' ? comprimirBrotli(cuerpo, brotli) : comprimirGzip(cuerpo, { level: NIVEL_GZIP }),
    );
  }
  return comprimidos.get(clave);
}

const TEXTO_PUBLICADO = /\.(?:html|css|js|mjs|json|webmanifest|svg|txt|md|xml)$/u;

export async function precomprimir(artefacto) {
  const inicio = ahora();
  const tareas = [];
  let bytes = 0;
  for (const [ruta, ficha] of artefacto.fichas) {
    if (ruta.startsWith('web/') && TEXTO_PUBLICADO.test(ruta)) {
      tareas.push(comprimir(artefacto.leer(ruta), 'br', ficha.sha256));
      bytes += ficha.bytes;
    }
  }
  const comprimidosBr = await Promise.all(tareas);
  const servidos = comprimidosBr.reduce((suma, cuerpo) => suma + cuerpo.length, 0);
  return { archivos: tareas.length, bytesSinComprimir: bytes, bytesBrotli: servidos, ms: Math.round(ahora() - inicio) };
}

function elegirCodificacion(aceptadas) {
  const lista = String(aceptadas ?? '')
    .split(',')
    .map((parte) => parte.trim().split(';')[0]);
  if (lista.includes('br')) {
    return 'br';
  }
  return lista.includes('gzip') ? 'gzip' : null;
}

function crearEnlace(bytesPorSegundo) {
  let libreDesde = 0;
  return async (bytes) => {
    if (!bytesPorSegundo) {
      return;
    }
    const momento = performance.now();
    libreDesde = Math.max(momento, libreDesde) + (bytes * MS_POR_SEGUNDO) / bytesPorSegundo;
    await esperar(libreDesde - momento);
  };
}

const cortada = (res) => Boolean(res.destroyed || res.stream?.destroyed);

function seVacia(res) {
  if (cortada(res)) {
    return Promise.resolve();
  }
  return new Promise((ok) => {
    const listo = () => {
      res.off('drain', listo);
      res.off('close', listo);
      ok();
    };
    res.on('drain', listo);
    res.on('close', listo);
  });
}

async function enviar(res, cuerpo, turno, envio) {
  for (let desde = 0; desde < cuerpo.length; desde += TROZO) {
    if (cortada(res)) {
      return false;
    }
    const trozo = cuerpo.subarray(desde, desde + TROZO);
    envio.anotar('turnos', 1);
    await turno(trozo.length);
    if (cortada(res)) {
      return false;
    }
    envio.anotar('bytes', trozo.length);
    if (!res.write(trozo)) {
      await seVacia(res);
    }
  }
  if (cortada(res)) {
    return false;
  }
  res.end();
  return true;
}

function cuentaDelEnvio(res) {
  const envio = { turnos: 0, bytes: 0, turnosTrasElCierre: 0, bytesTrasElCierre: 0 };
  let cerrada = false;
  res.once('close', () => {
    cerrada = true;
  });
  return {
    envio,
    anotar(campo, cantidad) {
      envio[campo] += cantidad;
      if (cerrada) {
        envio[`${campo}TrasElCierre`] += cantidad;
      }
    },
  };
}

async function leerCuerpo(req) {
  const partes = [];
  for await (const parte of req) {
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

function reenviar({ req, cuerpo, arriba, propio, agente }) {
  const cabeceras = {};
  for (const [nombre, valor] of Object.entries(req.headers)) {
    if (!nombre.startsWith(':') && !DE_CONEXION.has(nombre)) {
      cabeceras[nombre] = ['origin', 'referer'].includes(nombre) ? String(valor).replace(propio, arriba.origin) : valor;
    }
  }
  cabeceras.host = arriba.host;
  cabeceras['user-agent'] = IDENTIDAD_WEB['User-Agent'];
  return new Promise((ok, fallo) => {
    const salida = pedirHttp(
      {
        host: arriba.hostname,
        port: arriba.port,
        path: req.url,
        method: req.method,
        headers: cabeceras,
        agent: agente,
      },
      async (respuesta) => {
        try {
          ok({ estado: respuesta.statusCode ?? 0, cabeceras: respuesta.headers, cuerpo: await leerCuerpo(respuesta) });
        } catch (error) {
          fallo(error);
        }
      },
    );
    salida.once('error', fallo);
    salida.end(cuerpo);
  });
}

function cabecerasDeSalida(cabeceras, { arriba, propio, codificacion, longitud }) {
  const salida = {};
  for (const [nombre, valor] of Object.entries(cabeceras)) {
    if (!DE_CONEXION.has(nombre) && nombre !== 'content-length') {
      salida[nombre] = nombre === 'location' ? String(valor).replace(arriba.origin, propio) : valor;
    }
  }
  if (codificacion) {
    salida['content-encoding'] = codificacion;
    salida.vary = salida.vary ? `${salida.vary}, accept-encoding` : 'accept-encoding';
  }
  salida['content-length'] = String(longitud);
  return salida;
}

async function cuerpoDeSalida(req, respuesta, huella) {
  const tipo = String(respuesta.cabeceras['content-type'] ?? '');
  const codificacion = elegirCodificacion(req.headers['accept-encoding']);
  const yaComprimido = Boolean(respuesta.cabeceras['content-encoding']);
  if (req.method === 'HEAD' || !codificacion || yaComprimido || !COMPRIMIBLE.test(tipo) || !respuesta.cuerpo.length) {
    return { cuerpo: respuesta.cuerpo, codificacion: null, tipo };
  }
  return { cuerpo: await comprimir(respuesta.cuerpo, codificacion, huella), codificacion, tipo };
}

async function atender(req, res, estado) {
  const { condicion, arriba, propio, registro, agente, identidad, turno } = estado;
  const entrada = {
    ruta: new URL(req.url, propio).pathname,
    metodo: req.method,
    destino: req.headers['sec-fetch-dest'] ?? null,
    protocolo: req.httpVersion,
    identidadEsperada: req.headers['user-agent'] === identidad['User-Agent'],
    aceptada: req.headers['accept-encoding'] ?? null,
    llegada: ahora(),
  };
  registro.push(entrada);
  estado.enCurso += 1;
  try {
    const respuesta = await reenviar({ req, cuerpo: await leerCuerpo(req), arriba, propio, agente });
    entrada.huella = createHash('sha256').update(respuesta.cuerpo).digest('hex');
    const { cuerpo, codificacion, tipo } = await cuerpoDeSalida(req, respuesta, entrada.huella);
    Object.assign(entrada, { estado: respuesta.estado, tipo, codificacion, sinComprimir: respuesta.cuerpo.length });
    entrada.tamano = req.method === 'HEAD' ? 0 : cuerpo.length;
    await esperar(condicion.latenciaMs);
    const salida = cabecerasDeSalida(respuesta.cabeceras, { arriba, propio, codificacion, longitud: entrada.tamano });
    res.writeHead(respuesta.estado, salida);
    const cuenta = cuentaDelEnvio(res);
    entrada.envio = cuenta.envio;
    entrada.completa = await enviar(res, req.method === 'HEAD' ? Buffer.alloc(0) : cuerpo, turno, cuenta);
  } finally {
    entrada.servidos = entrada.envio?.bytes ?? 0;
    entrada.fin = ahora();
    estado.enCurso -= 1;
    estado.ultima = entrada.fin;
  }
}

async function esperarCalma(estado, silencioMs, plazoMs) {
  const limite = ahora() + plazoMs;
  const sondeo = Math.min(silencioMs, SONDEO_DE_CALMA_MS);
  while (ahora() < limite) {
    if (estado.enCurso === 0 && ahora() - estado.ultima >= silencioMs) {
      return true;
    }
    await esperar(sondeo);
  }
  return false;
}

export async function crearServidorDelEnsayo({ origenDeArriba, condicion, identidad, bytesPorSegundo }) {
  const estado = {
    condicion,
    identidad,
    arriba: new URL(origenDeArriba),
    propio: '',
    registro: [],
    errores: [],
    agente: new Agent({ keepAlive: true }),
    turno: crearEnlace(bytesPorSegundo),
    enCurso: 0,
    ultima: ahora(),
  };
  const sesiones = new Set();
  const servidor = createSecureServer({ ...TLS, allowHTTP1: true }, (req, res) => {
    void atender(req, res, estado).catch((error) => {
      estado.errores.push(String(error));
      if (!res.headersSent) {
        res.writeHead(ESTADO_HTTP.pasarelaIncorrecta);
      }
      res.end();
    });
  });
  servidor.on('session', (sesion) => sesiones.add(sesion));
  servidor.on('secureConnection', (conexion) => sesiones.add(conexion));
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  estado.propio = `https://127.0.0.1:${servidor.address().port}`;
  return {
    origen: estado.propio,
    registro: estado.registro,
    errores: estado.errores,
    enCurso: () => estado.enCurso,
    esperarCalma: (silencioMs, plazoMs) => esperarCalma(estado, silencioMs, plazoMs),
    async cerrar() {
      estado.agente.destroy();
      const cerrado = new Promise((ok) => servidor.close(() => ok()));
      for (const sesion of sesiones) {
        sesion.destroy();
      }
      await cerrado;
    },
  };
}

export const ENTORNO_SINTETICO_DEL_OFICIAL = Object.freeze({
  FARO_CLAVE_GENERAL: 'clave-general-sintetica-del-ensayo',
  FARO_SESION_PORTAL: 'firma-portal-sintetica-del-ensayo-de-mas-de-32-bytes',
  FARO_LIMITE_PORTAL: 'limite-portal-sintetico-del-ensayo-de-mas-de-32-bytes',
});

export const RUTAS_DEL_OFICIAL = Object.freeze(['/', '/acceso-web']);

export function assetsDelArtefacto({ fichas, leer }) {
  return {
    fetch: async (peticion) => {
      const ruta = `web${new URL(peticion.url).pathname}`;
      return fichas.has(ruta) ? new Response(leer(ruta)) : new Response(null, { status: ESTADO_HTTP.noEncontrado });
    },
  };
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function respuestasDe(worker, assets) {
  const respuestas = {};
  for (const ruta of RUTAS_DEL_OFICIAL) {
    const peticion = new Request(`https://127.0.0.1${ruta}`, {
      headers: { accept: 'text/html', 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' },
    });
    const respuesta = await worker.default.fetch(peticion, { ...ENTORNO_SINTETICO_DEL_OFICIAL, ASSETS: assets });
    respuestas[ruta] = { estado: respuesta.status, sha256: sha256(Buffer.from(await respuesta.arrayBuffer())) };
  }
  return respuestas;
}

const QUIEN = Object.freeze({
  oficial: { worker: 'Worker oficial', de: 'del artefacto medido', desde: 'desde el artefacto medido' },
  privado: { worker: 'Worker privado', de: 'de su construcción', desde: 'desde su construcción' },
});

function comprobarWorkerDe(destino, servido, medido) {
  const { worker, de, desde } = QUIEN[destino];
  const rutaEsperada = join(medido.carpeta, 'worker/worker.mjs');
  if (servido.ruta !== rutaEsperada) {
    throw new Error(`El ${worker} servido (${servido.ruta}) no es el ${de} (${rutaEsperada})`);
  }
  const descriptor = readFileSync(join(medido.carpeta, 'artefacto.json'));
  if (sha256(descriptor) !== medido.sha256Artefacto) {
    throw new Error(`El artefacto.json de ${medido.carpeta} ha cambiado desde que se cargó`);
  }
  const ficha = JSON.parse(descriptor.toString('utf8')).archivos.find((a) => a.ruta === 'worker/worker.mjs');
  const huella = sha256(readFileSync(servido.ruta));
  if (!ficha || huella !== ficha.sha256 || huella !== medido.sha256) {
    throw new Error(`El ${worker} servido (${huella}) no coincide con el de su artefacto.json (${ficha?.sha256})`);
  }
  if (servido.worker !== medido.worker) {
    throw new Error(`El módulo del ${worker} servido no es el cargado ${desde}`);
  }
  return huella;
}

export async function comprobarWorkerOficial(servido, medido) {
  const huella = comprobarWorkerDe('oficial', servido, medido);
  const respuestas = await respuestasDe(servido.worker, assetsDelArtefacto(medido));
  for (const ruta of RUTAS_DEL_OFICIAL) {
    if (respuestas[ruta].estado !== ESTADO_HTTP.correcto) {
      throw new Error(`${ruta}: el Worker oficial del artefacto medido responde ${respuestas[ruta].estado}, no 200`);
    }
  }
  return {
    destino: 'oficial',
    worker: { ruta: servido.ruta, sha256: huella },
    artefacto: { carpeta: medido.carpeta, sha256: medido.sha256Artefacto },
    respuestas,
    comprobado: true,
  };
}

export function comprobarWorkerPrivado(construccion) {
  const { artefacto, privado } = construccion;
  if (!privado) {
    throw new Error('La construcción no dice qué Worker privado sirve su web');
  }
  const huella = comprobarWorkerDe('privado', { ruta: privado.ruta, worker: artefacto.worker }, privado);
  return {
    destino: 'privado',
    worker: { ruta: privado.ruta, sha256: huella },
    artefacto: { carpeta: privado.carpeta, sha256: privado.sha256Artefacto },
    web: { carpeta: artefacto.directorio },
    comprobado: true,
  };
}

export async function servidorOficialDe(construccion, servido = construccion?.oficial) {
  if (!construccion?.oficial) {
    throw new Error(
      'La portada y el acceso salen del Worker oficial del artefacto medido: indica una construcción de destino oficial ' +
        '(--destino-cloudflare oficial) con su --worker-privado',
    );
  }
  const procedencia = await comprobarWorkerOficial(servido, construccion.oficial);
  const servidor = await crearServidorOficial({
    worker: servido.worker,
    assets: assetsDelArtefacto(construccion.oficial),
  });
  return { ...servidor, procedencia };
}

async function responderOficial(req, res, { worker, assets }) {
  const origen = `http://${req.headers.host}`;
  const respuesta = await worker.default.fetch(adaptarSolicitud(req, origen), {
    ...ENTORNO_SINTETICO_DEL_OFICIAL,
    ASSETS: assets,
  });
  const cuerpo = Buffer.from(await respuesta.arrayBuffer());
  res.writeHead(respuesta.status, Object.fromEntries(respuesta.headers));
  res.end(req.method === 'HEAD' ? undefined : cuerpo);
}

export async function crearServidorOficial({ worker, assets }) {
  const peticiones = [];
  const errores = [];
  const servidor = createServer((req, res) => {
    const peticion = {
      ruta: new URL(`http://${req.headers.host}${req.url}`).pathname,
      metodo: req.method ?? 'GET',
      destino: req.headers['sec-fetch-dest'] ?? null,
    };
    peticiones.push(peticion);
    res.once('finish', () => {
      Object.assign(peticion, { estado: res.statusCode });
    });
    void responderOficial(req, res, { worker, assets }).catch((error) => {
      errores.push(String(error));
      if (!res.headersSent) {
        res.writeHead(ESTADO_HTTP.errorInterno);
      }
      res.end();
    });
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  return {
    origen: `http://127.0.0.1:${servidor.address().port}`,
    peticiones,
    errores,
    cerrar: () => {
      servidor.closeAllConnections();
      return new Promise((ok) => servidor.close(() => ok()));
    },
  };
}
