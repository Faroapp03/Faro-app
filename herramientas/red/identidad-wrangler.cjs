const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const diagnostico = require('./diagnostico-wrangler.cjs');
const compatibilidad = require('./compatibilidad-wrangler.json');
// La API de despliegue recibe la identidad del CLI cuya versión y huellas se validan aquí.
const identidad = { 'User-Agent': `wrangler/${compatibilidad.version}` };
const CAMPOS = new Set(['user-agent', 'sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform']);

/**
 * @param {string} raiz
 */
function comprobarWrangler(raiz) {
  const paquete = JSON.parse(readFileSync(resolve(raiz, 'package.json'), 'utf8'));
  if (paquete.version !== compatibilidad.version) {
    throw new Error('Wrangler incompatible con el perfil de red');
  }
  for (const [ruta, huella] of Object.entries(compatibilidad.archivos)) {
    const actual = createHash('sha256')
      .update(readFileSync(resolve(raiz, ruta)))
      .digest('hex');
    if (actual !== huella) {
      throw new Error('Transporte de Wrangler no comprobado');
    }
  }
}
/**
 * @param {unknown} entrada
 * @returns {Record<string,string>|string[]}
 */
function cabeceras(entrada) {
  if (
    entrada &&
    Object.getPrototypeOf(entrada) === Object.prototype &&
    Object.values(entrada).every((v) => typeof v === 'string')
  ) {
    return {
      ...Object.fromEntries(Object.entries(entrada).filter(([nombre]) => !CAMPOS.has(nombre.toLowerCase()))),
      ...identidad,
    };
  }
  if (!Array.isArray(entrada) || entrada.length % 2 !== 0 || !entrada.every((v) => typeof v === 'string')) {
    throw new Error('Cabeceras del despachador incompatibles');
  }
  const salida = [];
  for (let i = 0; i < entrada.length; i += 2) {
    if (!CAMPOS.has(entrada[i].toLowerCase())) {
      salida.push(entrada[i], entrada[i + 1]);
    }
  }
  return [...salida, ...Object.entries(identidad).flat()];
}
/**
 * @param {string} recurso
 * @param {string} script
 * @param {string} ruta
 * @returns {boolean}
 */
function esActivo(recurso, script, ruta) {
  const activos = `${ruta}assets/upload`;
  return (
    recurso === `${script}assets-upload-session` ||
    recurso === activos ||
    (recurso.startsWith(`${activos}/`) && /^[0-9a-f]{32,64}$/u.test(recurso.slice(activos.length + 1)))
  );
}

/** @param {string | URL} origin */
function origenAdmitido(origin) {
  const sitio = String(origin).replace(/\/$/u, '');
  return (
    sitio === 'https://api.cloudflare.com' ||
    (/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/u.test(sitio) && process.env.CLOUDFLARE_API_BASE_URL === `${sitio}/client/v4`)
  );
}

/**
 * @param {string[]} args
 * @returns {(opciones: {origin: string | URL, method: string, path: string}) => void}
 */
function limitarVersiones(args) {
  const [grupo, operacion] = args;
  if (grupo !== 'versions' || (operacion !== 'upload' && operacion !== 'deploy')) {
    return () => {};
  }
  const i = args.indexOf('--config');
  if (i < 0 || !args[i + 1] || i !== args.lastIndexOf('--config')) {
    throw new Error('Falta la configuración única de la orden');
  }
  const cuenta = JSON.parse(readFileSync(args[i + 1], 'utf8'));
  if (
    typeof cuenta.name !== 'string' ||
    typeof cuenta.account_id !== 'string' ||
    !/^[0-9a-f]{32}$/.test(cuenta.account_id) ||
    !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(cuenta.name)
  ) {
    throw new Error('Identidad del servicio no admitida');
  }
  const ruta = `/client/v4/accounts/${cuenta.account_id}/workers/`;
  const script = `${ruta}scripts/${cuenta.name}/`;
  const sube = operacion === 'upload';
  const destino = script + (sube ? 'versions' : 'deployments');
  let emitida = false;
  return ({ method, path, origin }) => {
    if (['GET', 'HEAD'].includes(method)) {
      return;
    }
    if (emitida || method !== 'POST' || typeof path !== 'string') {
      throw new Error('Orden de escritura repetida o no reconocida');
    }
    if (!origenAdmitido(origin)) {
      throw new Error('Origen de la orden inesperado');
    }
    const recurso = path.split('?')[0];
    if (sube && esActivo(recurso, script, ruta)) {
      return;
    }
    if (recurso !== destino) {
      throw new Error('Recurso distinto de la orden autorizada');
    }
    emitida = true;
  };
}

/**
 * @returns {void}
 */
function instalarDispatcher() {
  const original = Object.defineProperty;
  const claves = new Set([Symbol.for('undici.globalDispatcher.1'), Symbol.for('undici.globalDispatcher.2')]);
  const autorizar = limitarVersiones(process.argv.slice(2));
  const registrar = diagnostico.observar(process.env.WRANGLER_OUTPUT_FILE_PATH);
  const adaptados = new WeakMap();
  Object.defineProperty = function definir(objeto, clave, descriptor) {
    if (objeto !== globalThis || !claves.has(clave)) {
      return original(objeto, clave, descriptor);
    }
    const agente = descriptor.value;
    if (!agente || typeof agente.dispatch !== 'function') {
      throw new Error('Despachador de Wrangler incompatible');
    }
    let adaptado = adaptados.get(agente);
    if (!adaptado) {
      adaptado = new Proxy(agente, {
        get(destino, propiedad) {
          if (propiedad === 'dispatch') {
            return function dispatch(opciones, handler) {
              registrar?.(opciones.method);
              autorizar(opciones);
              return Reflect.apply(destino.dispatch, destino, [
                { ...opciones, headers: cabeceras(opciones.headers) },
                handler,
              ]);
            };
          }
          const valor = Reflect.get(destino, propiedad, destino);
          return typeof valor === 'function' ? valor.bind(destino) : valor;
        },
      });
      adaptados.set(agente, adaptado);
    }
    return original(objeto, clave, { ...descriptor, value: adaptado });
  };
}
comprobarWrangler(resolve(__dirname, '../../node_modules/wrangler'));
instalarDispatcher();
module.exports = { comprobarWrangler, cabeceras };
