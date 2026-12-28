const { channel } = require('node:diagnostics_channel');
const { lstatSync, readFileSync, realpathSync, writeFileSync } = require('node:fs');
const { basename, dirname, resolve } = require('node:path');
const PRIVADO = 0o600;
const MAX_MARCA = 64;
const HTTP_FALLIDO = /^[3-5][0-9]{2}$/u;
const CONSULTA_DENEGADA = /^(entorno|enlaces|rutas|dominios|subdominio|horarios) GET 40[13] http$/u;
const METODOS = ['GET', 'POST', 'HEAD'];
const FASES = new Map([
  [/^services\/[^/]+$/, 'servicio'],
  [/^services\/[^/]+\/environments\/[^/]+$/, 'entorno'],
  [/^services\/[^/]+\/environments\/[^/]+\/bindings$/, 'enlaces'],
  [/^services\/[^/]+\/environments\/[^/]+\/routes$/, 'rutas'],
  [/^services\/[^/]+\/environments\/[^/]+\/subdomain$/, 'subdominio'],
  [/^domains\/records$/, 'dominios'],
  [/^scripts\/[^/]+\/schedules$/, 'horarios'],
  [/^scripts\/[^/]+\/secrets$/, 'nombres'],
  [/^scripts\/[^/]+\/settings$/, 'ajustes'],
  [/^scripts\/[^/]+\/assets-upload-session$/, 'sesion'],
  [/^assets\/upload(?:\/[^/]+)?$/, 'recursos'],
  [/^scripts\/[^/]+\/versions(?:\/[^/]+)?$/, 'versiones'],
  [/^scripts\/[^/]+\/deployments(?:\/[^/]+)?$/, 'despliegues'],
]);
const CODIGOS = new Map([
  ['ENOTFOUND', 'dns'],
  ['EAI_AGAIN', 'dns'],
  ['ETIMEDOUT', 'plazo'],
  ['UND_ERR_CONNECT_TIMEOUT', 'plazo'],
  ['UND_ERR_HEADERS_TIMEOUT', 'plazo'],
  ['ECONNRESET', 'conexion'],
  ['ECONNREFUSED', 'conexion'],
  ['UND_ERR_SOCKET', 'conexion'],
  ['CERT_HAS_EXPIRED', 'tls'],
  ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'tls'],
]);

/**
 * @typedef {{ request?: {origin?: string | URL, path?: string, method?: string},
 * response?: {statusCode?: number}, error?: {code?: string} }} Evento
 */

/** @param {string} ruta */
function faseDe(ruta) {
  return [...FASES].find(([patron]) => patron.test(ruta))?.[1];
}

/** @param {Evento} evento */
function clasificar({ request, response, error }) {
  if (!request || String(request.origin) !== 'https://api.cloudflare.com') {
    return;
  }
  const { path, method } = request;
  if (typeof path !== 'string' || typeof method !== 'string' || !METODOS.includes(method)) {
    return;
  }
  const ruta = /^\/client\/v4\/accounts\/[a-f0-9]{32}\/workers\/(.+)$/u.exec(path.split('?')[0] ?? '')?.[1];
  const fase = ruta && faseDe(ruta);
  if (!fase) {
    return;
  }
  if (error) {
    return [fase, method, 0, CODIGOS.get(error.code ?? '') ?? 'transporte'].join(' ');
  }
  const http = response?.statusCode;
  if (typeof http === 'number' && HTTP_FALLIDO.test(String(http))) {
    return [fase, method, http, 'http'].join(' ');
  }
  return;
}

/** @param {string | undefined} salida */
function observar(salida) {
  if (!salida || dirname(salida) !== process.cwd() || !/^salida-[0-9]+\.ndjson$/u.test(basename(salida))) {
    return;
  }
  // El lanzador hereda el mismo preload. Solo el CLI verificado puede acreditar las lecturas.
  const cli = resolve(__dirname, '../../node_modules/wrangler/wrangler-dist/cli.js');
  const subida =
    process.argv[2] === 'versions' && process.argv[3] === 'upload' && process.argv[1] === realpathSync(cli);
  let consultada = false;
  let escritura = false;
  /** @param {unknown} metodo */
  function registrarMetodo(metodo) {
    if (metodo === 'GET') {
      consultada = true;
    } else if (metodo !== 'HEAD') {
      escritura = true;
    }
  }
  /** @type {string | undefined} */
  let marca;
  /** @param {unknown} mensaje */
  function registrar(mensaje) {
    try {
      // La consulta de ajustes puede fallar sin impedir la subida.
      if (!marca || marca.startsWith('ajustes ')) {
        marca = clasificar(/** @type {Evento} */ (mensaje)) ?? marca;
      }
    } catch {
      // Este observador no interviene en la petición.
    }
  }
  process.once('exit', (codigo) => {
    try {
      const lectura = codigo === 1 && subida && consultada && !escritura;
      const dato = lectura ? `lectura ${marca ?? 'sin-fallo-http'}` : marca;
      if (codigo && dato) {
        writeFileSync(`${salida}.fallo`, dato, { mode: PRIVADO, flag: 'wx' });
      }
    } catch {
      // Mantener el código de salida original.
    }
  });
  channel('undici:request:create').subscribe((mensaje) => {
    try {
      const metodo = /** @type {Evento} */ (mensaje).request?.method;
      if (metodo !== 'GET' && metodo !== 'HEAD') {
        escritura = true;
      }
    } catch {
      escritura = true;
    }
  });
  channel('undici:request:headers').subscribe(registrar);
  channel('undici:request:error').subscribe(registrar);
  return registrarMetodo;
}

/** @param {string} marca */
function admitida(marca) {
  const [fase, metodo, estado, codigo] = marca.split(' ');
  if (!fase || !metodo || !estado || !codigo || marca !== [fase, metodo, estado, codigo].join(' ')) {
    return;
  }
  if (![...FASES.values()].includes(fase) || !METODOS.includes(metodo)) {
    return;
  }
  return codigo === 'http'
    ? HTTP_FALLIDO.test(estado)
    : estado === '0' && [...CODIGOS.values(), 'transporte'].includes(codigo);
}

/** @param {string} salida */
function informar(salida) {
  try {
    const archivo = `${salida}.fallo`;
    const datos = lstatSync(archivo);
    if (!datos.isFile() || datos.size > MAX_MARCA || (datos.mode & 0o777) !== PRIVADO || datos.nlink !== 1) {
      return;
    }
    const dato = readFileSync(archivo, 'utf8');
    if (dato === 'lectura sin-fallo-http') {
      return 'lectura';
    }
    const lectura = dato.startsWith('lectura ');
    const marca = lectura ? dato.slice('lectura '.length) : dato;
    if (admitida(marca)) {
      process.stderr.write(`wrangler ${marca}\n`);
      if (lectura && CONSULTA_DENEGADA.test(marca)) {
        return 'denegada';
      }
    }
  } catch {
    // No se observó un fallo HTTP o de transporte con formato reconocido.
  }
  return;
}

module.exports = { observar, informar };
