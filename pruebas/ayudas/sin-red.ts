import dgram from 'node:dgram';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import net, { isIP } from 'node:net';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

export class ConexionExternaProhibida extends Error {
  readonly code = 'ECONEXIONEXTERNAPROHIBIDA';
}

export const PRECARGA_SIN_RED = import.meta.url;
const NOMBRES_LOCALES = new Set(['localhost', '']);
const IPV4 = 4;
const IPV6 = 6;

export function esAnfitrionLocal(anfitrion: string | undefined): boolean {
  const limpio = (anfitrion ?? '').replace(/^\[|\]$/gu, '').split('%')[0] ?? '';
  if (NOMBRES_LOCALES.has(limpio)) {
    return true;
  }
  if (isIP(limpio) === IPV4) {
    return limpio.startsWith('127.');
  }
  return isIP(limpio) === IPV6 && (limpio === '::1' || limpio.startsWith('::ffff:127.'));
}

function error(que: string, destino: unknown): ConexionExternaProhibida {
  return new ConexionExternaProhibida(`${que} externa prohibida en las pruebas: ${String(destino)}`);
}

function anfitrionDeConexion(argumentos: unknown[]): string | undefined {
  const [primero, segundo] = argumentos;
  if (Array.isArray(primero)) {
    return anfitrionDeConexion(primero);
  }
  if (typeof primero === 'object' && primero !== null) {
    const opciones = primero as { host?: string; path?: string };
    return opciones.path === undefined ? (opciones.host ?? 'localhost') : 'localhost';
  }
  if (typeof primero === 'string' && Number.isNaN(Number(primero))) {
    return 'localhost';
  }
  return typeof segundo === 'string' ? segundo : 'localhost';
}

type Funcion = (...argumentos: unknown[]) => unknown;

function envolver(objeto: object, nombre: string, comprobar: (argumentos: unknown[]) => void): void {
  const original = Reflect.get(objeto, nombre) as Funcion | undefined;
  if (typeof original !== 'function') {
    return;
  }
  Reflect.set(objeto, nombre, function soloLocal(this: unknown, ...argumentos: unknown[]) {
    comprobar(argumentos);
    return Reflect.apply(original, this, argumentos);
  });
}

function envolverPromesa(objeto: object, nombre: string, comprobar: (argumentos: unknown[]) => void): void {
  const original = Reflect.get(objeto, nombre) as Funcion | undefined;
  if (typeof original !== 'function') {
    return;
  }
  Reflect.set(objeto, nombre, function soloLocal(this: unknown, ...argumentos: unknown[]) {
    try {
      comprobar(argumentos);
    } catch (fallo) {
      return Promise.reject(fallo);
    }
    return Reflect.apply(original, this, argumentos);
  });
}

function nombreLocal([anfitrion]: unknown[]): void {
  if (!esAnfitrionLocal(typeof anfitrion === 'string' ? anfitrion : undefined)) {
    throw error('Resolución', anfitrion);
  }
}

envolver(net.Socket.prototype, 'connect', (argumentos) => {
  const anfitrion = anfitrionDeConexion(argumentos);
  if (!esAnfitrionLocal(anfitrion)) {
    throw error('Conexión', anfitrion);
  }
});

const METODOS_DNS = Object.keys(dns).filter((nombre) => /^(lookup|lookupService|resolve\w*|reverse)$/u.test(nombre));
for (const nombre of METODOS_DNS) {
  envolver(dns, nombre, nombreLocal);
  envolverPromesa(dns.promises, nombre, nombreLocal);
  envolver(dns.Resolver.prototype, nombre, nombreLocal);
  envolverPromesa(dns.promises.Resolver.prototype, nombre, nombreLocal);
}

for (const nombre of ['send', 'connect']) {
  envolver(dgram.Socket.prototype, nombre, (argumentos) => {
    const direccion = argumentos.slice(1).find((valor) => typeof valor === 'string');
    if (typeof direccion === 'string' && !esAnfitrionLocal(direccion)) {
      throw error('Envío', direccion);
    }
  });
}

syncBuiltinESMExports();

function envolverEval(codigo: string): URL {
  const base = pathToFileURL(`${process.cwd()}/`).href;
  const modulo = [
    "import { createRequire } from 'node:module';",
    `await import(${JSON.stringify(PRECARGA_SIN_RED)});`,
    `const require = createRequire(${JSON.stringify(base)});`,
    'const module = { exports: {} };',
    `new Function('require', 'module', 'exports', '__filename', '__dirname', ${JSON.stringify(codigo)})(require, module, module.exports, '[worker eval]', process.cwd());`,
  ].join('\n');
  return new URL(`data:text/javascript,${encodeURIComponent(modulo)}`);
}

const conPrecarga = (lista: readonly string[]): boolean => lista.some((opcion) => opcion.includes('sin-red'));

function execArgvConPrecarga(propios: readonly string[] | undefined): string[] | undefined {
  const opcion = `--import=${PRECARGA_SIN_RED}`;
  if (propios !== undefined) {
    return conPrecarga(propios) ? [...propios] : [...propios, opcion];
  }
  return conPrecarga(process.execArgv) ? undefined : [opcion];
}

class WorkerSinRed extends Worker {
  constructor(
    archivo: ConstructorParameters<typeof Worker>[0],
    opciones: ConstructorParameters<typeof Worker>[1] = {},
  ) {
    if (opciones.eval === true && typeof archivo === 'string') {
      super(envolverEval(archivo), { ...opciones, eval: false });
      return;
    }
    super(archivo, { ...opciones, execArgv: execArgvConPrecarga(opciones.execArgv) });
  }
}
const hilos = await import('node:worker_threads');
Reflect.set(hilos.default, 'Worker', WorkerSinRed);
syncBuiltinESMExports();
