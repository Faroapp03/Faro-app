import { type SpawnSyncOptionsWithBufferEncoding, type SpawnSyncReturns, spawnSync } from 'node:child_process';
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUTAS } from '../../src/plataforma/node/rutas.ts';
import diagnostico from '../red/diagnostico-wrangler.cjs';
import { conAcusePrivado } from './acuse-versiones.ts';
import {
  comprobarArtefactoCloudflare,
  type DescriptorArtefactoCloudflare,
  leerDescriptorArtefactoCloudflare,
} from './artefacto.ts';
import { montarAssetsDeEntrega } from './assets-de-entrega.ts';
import { cerrado, ErrorVersionesCloudflare, exigir, objeto, texto, UUID } from './contrato-versiones.ts';
import {
  comprobarAnterior,
  confirmarDespliegue,
  type Deployment,
  deploymentDe,
  EstadoDespliegueAtrasado,
  PLAZO_LECTURA_MS,
  RELOJ,
  type RelojDespliegue,
  type Versiones,
  versionesDe,
} from './estado-versiones.ts';
import {
  comprobarPareja,
  configuracionDe,
  perfilCompacto,
  perfilParaArtefactoCompacto,
  SERVICIOS_CLOUDFLARE,
  type ServicioCloudflare,
} from './perfil-versiones.ts';
import type { PerfilEntorno } from './preparar-despliegue.ts';

export { ErrorVersionesCloudflare } from './contrato-versiones.ts';

const MAX_SOLICITUD = 16_384;
const MAX_CONFIGURACION = 1_048_576;
const MAX_SALIDA = 16_777_216;
const PLAZO_MS = 120_000;
const PRIVADO = 0o600;
const DIRECTORIO_PRIVADO = 0o700;
const MASCARA_PERMISOS = 0o777;
const ARGUMENTOS_CLI = 3;
const SHA40 = /^[0-9a-f]{40}$/;
const SHA64 = /^[0-9a-f]{64}$/;
const HEX16 = /^[0-9a-f]{16}$/;
const PERFIL_WRANGLER = fileURLToPath(new URL('../red/identidad-wrangler.cjs', import.meta.url));
const WRANGLER = fileURLToPath(new URL('../../node_modules/wrangler/bin/wrangler.js', import.meta.url));
type Operacion = 'subir' | 'estado' | 'desplegar' | 'versiones';
interface IdentidadArtefacto {
  readonly revisionCodigo: string;
  readonly huellaPaquete: string;
  readonly sha256Artefacto: string;
}
interface Solicitud {
  readonly version: 1;
  readonly operacion: Operacion;
  readonly servicio: ServicioCloudflare;
  readonly intencionId: string;
  readonly configuracion: string;
  readonly configuracionCursos: string;
  readonly artefacto: IdentidadArtefacto & { readonly ruta: string };
  readonly versionId?: string;
  readonly anteriorDeploymentId?: string;
  readonly marcaOrden?: string;
}
export interface RespuestaVersionesCloudflare {
  readonly version: 1;
  readonly operacion: Operacion;
  readonly servicio: ServicioCloudflare;
  readonly intencionId: string;
  readonly artefacto: IdentidadArtefacto | null;
  readonly resultado: Deployment | Versiones | { readonly versionId: string };
}
export interface OrdenWrangler {
  readonly argumentos: readonly string[];
  readonly cwd: string;
  readonly entorno: NodeJS.ProcessEnv;
  readonly stdout: string;
  readonly stderr: string;
  readonly ndjson: string;
  readonly plazoLecturaMs?: number;
}
export type EjecutorWrangler = (orden: OrdenWrangler) => { readonly status: number | null };
type LanzadorWrangler = (
  argumentos: readonly string[],
  opciones: SpawnSyncOptionsWithBufferEncoding,
) => SpawnSyncReturns<Buffer>;
function ruta(valor: unknown): valor is string {
  return typeof valor === 'string' && isAbsolute(valor) && !valor.includes('\0');
}
function identidad(valor: unknown): asserts valor is Solicitud['artefacto'] {
  exigir(cerrado(valor, 'ruta,revisionCodigo,huellaPaquete,sha256Artefacto'), 'entrada-invalida');
  exigir(ruta(valor.ruta) && texto(valor.revisionCodigo, SHA40), 'entrada-invalida');
  exigir(texto(valor.huellaPaquete, HEX16) && texto(valor.sha256Artefacto, SHA64), 'entrada-invalida');
}
type SolicitudSinArtefacto = Omit<Solicitud, 'artefacto' | 'operacion'> & {
  readonly operacion: 'estado';
  readonly artefacto: null;
};
function solicitudDe(valor: unknown): Solicitud | SolicitudSinArtefacto {
  exigir(objeto(valor), 'entrada-invalida');
  const campos = 'version,operacion,servicio,intencionId,configuracion,configuracionCursos,artefacto';
  const base = valor.operacion === 'desplegar' ? `${campos},versionId,anteriorDeploymentId` : campos;
  const marcada = Object.hasOwn(valor, 'marcaOrden');
  exigir(cerrado(valor, marcada ? `${base},marcaOrden` : base), 'entrada-invalida');
  if (marcada) {
    exigir(
      (valor.operacion === 'estado' || valor.operacion === 'desplegar') &&
        valor.artefacto !== null &&
        texto(valor.marcaOrden, SHA64),
      'entrada-invalida',
    );
  }
  exigir(valor.version === 1 && texto(valor.intencionId, UUID) && ruta(valor.configuracion), 'entrada-invalida');
  exigir(ruta(valor.configuracionCursos) && valor.configuracionCursos !== valor.configuracion, 'entrada-invalida');
  exigir(['subir', 'estado', 'desplegar', 'versiones'].includes(String(valor.operacion)), 'entrada-invalida');
  exigir(SERVICIOS_CLOUDFLARE.includes(valor.servicio as ServicioCloudflare), 'entrada-invalida');
  if (valor.operacion === 'estado' && valor.artefacto === null) {
    return valor as unknown as SolicitudSinArtefacto;
  }
  identidad(valor.artefacto);
  if (valor.operacion === 'desplegar') {
    exigir(texto(valor.versionId, UUID) && texto(valor.anteriorDeploymentId, UUID), 'entrada-invalida');
  }
  return valor as unknown as Solicitud;
}
function leerPrivado(archivo: string, maximo: number): Buffer {
  const estado = lstatSync(archivo);
  exigir(estado.isFile() && !estado.isSymbolicLink() && estado.nlink === 1, 'entrada-invalida');
  exigir((estado.mode & MASCARA_PERMISOS) === PRIVADO && estado.size <= maximo, 'entrada-invalida');
  exigir(realpathSync(archivo) === resolve(archivo), 'entrada-invalida');
  const bytes = readFileSync(archivo);
  exigir(bytes.byteLength <= maximo, 'entrada-invalida');
  return bytes;
}
function json(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
function comprobarArtefacto(solicitud: Solicitud): void {
  try {
    const resumen = comprobarArtefactoCloudflare(solicitud.artefacto.ruta, solicitud.artefacto.sha256Artefacto);
    exigir(
      resumen.revisionCodigo === solicitud.artefacto.revisionCodigo &&
        resumen.huellaPaquete === solicitud.artefacto.huellaPaquete,
      'artefacto-invalido',
    );
  } catch {
    throw new ErrorVersionesCloudflare('artefacto-invalido');
  }
}
function dentro(raiz: string, destino: string): boolean {
  const desde = relative(realpathSync(raiz), realpathSync(destino));
  return desde === '' || (!isAbsolute(desde) && desde !== '..' && !desde.startsWith(`..${sep}`));
}
function temporalExterno(solicitud: Solicitud): string {
  const padre = realpathSync(tmpdir());
  exigir(!dentro(RUTAS.raiz, padre) && !dentro(solicitud.artefacto.ruta, padre), 'entrada-invalida');
  return mkdtempSync(join(padre, 'cloudflare-versiones-'));
}
function entornoPrivado(temporal: string): NodeJS.ProcessEnv {
  const entorno: NodeJS.ProcessEnv = {};
  for (const nombre of ['PATH', 'SYSTEMROOT', 'CLOUDFLARE_API_TOKEN']) {
    if (process.env[nombre] !== undefined) {
      entorno[nombre] = process.env[nombre];
    }
  }
  return {
    ...entorno,
    HOME: temporal,
    TMPDIR: temporal,
    CI: 'true',
    WRANGLER_SEND_METRICS: 'false',
    WRANGLER_LOG_PATH: join(temporal, 'wrangler.log'),
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false',
  };
}
function lanzarOficial(argumentos: readonly string[], opciones: SpawnSyncOptionsWithBufferEncoding) {
  return spawnSync(process.execPath, ['--require', PERFIL_WRANGLER, WRANGLER, ...argumentos], opciones);
}
export function crearEjecutorWrangler(lanzar: LanzadorWrangler = lanzarOficial): EjecutorWrangler {
  return (orden) => {
    const mutacion = orden.argumentos[0] === 'versions' && ['upload', 'deploy'].includes(orden.argumentos[1] ?? '');
    const resultado = lanzar(orden.argumentos, {
      cwd: orden.cwd,
      env: orden.entorno,
      timeout: mutacion ? PLAZO_MS : (orden.plazoLecturaMs ?? PLAZO_LECTURA_MS),
      maxBuffer: MAX_SALIDA,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    writeFileSync(orden.stdout, (resultado.stdout ?? Buffer.alloc(0)).subarray(0, MAX_SALIDA), {
      flag: 'wx',
      mode: PRIVADO,
    });
    writeFileSync(orden.stderr, (resultado.stderr ?? Buffer.alloc(0)).subarray(0, MAX_SALIDA), {
      flag: 'wx',
      mode: PRIVADO,
    });
    return { status: resultado.error ? null : resultado.status };
  };
}
function leerSalida(archivo: string): Buffer {
  const estado = lstatSync(archivo);
  exigir(estado.isFile() && !estado.isSymbolicLink() && estado.size <= MAX_SALIDA, 'resultado-invalido');
  const bytes = readFileSync(archivo);
  exigir(bytes.byteLength <= MAX_SALIDA, 'resultado-invalido');
  return bytes;
}
function registroNDJSON(archivo: string, tipo: string, nombre: unknown): Record<string, unknown> {
  const registros = new TextDecoder('utf-8', { fatal: true })
    .decode(leerSalida(archivo))
    .trim()
    .split('\n')
    .map((linea) => json(Buffer.from(linea)));
  const encontrados = registros.filter((r) => objeto(r) && r.type === tipo);
  exigir(encontrados.length === 1, 'resultado-invalido');
  const registro = encontrados[0];
  exigir(objeto(registro) && registro.version === 1 && registro.worker_name === nombre, 'resultado-invalido');
  return registro;
}
function rechazoDeSubida(orden: OrdenWrangler, status: number | null): boolean {
  const marca = diagnostico.informar(orden.ndjson);
  if (!marca || status !== 1 || orden.argumentos[0] !== 'versions' || orden.argumentos[1] !== 'upload') {
    return false;
  }
  const mensaje =
    marca === 'denegada'
      ? 'Unable to fetch bindings, routes, or services metadata from the dashboard'
      : 'This Worker has a pending Durable Object migration, which cannot be applied by';
  return leerSalida(orden.stderr).includes(mensaje);
}
interface Contexto {
  readonly solicitud: Solicitud;
  readonly configuracion: Record<string, unknown>;
  readonly temporal: string;
  readonly ejecutar: EjecutorWrangler;
  readonly reloj: RelojDespliegue;
  contador: number;
  mutacionLanzada: boolean;
}
function invocar(contexto: Contexto, argumentos: string[], plazoLecturaMs = PLAZO_LECTURA_MS): OrdenWrangler {
  const prefijo = join(contexto.temporal, `salida-${contexto.contador++}`);
  const ndjson = `${prefijo}.ndjson`;
  writeFileSync(ndjson, '', { flag: 'wx', mode: PRIVADO });
  const config = join(contexto.temporal, 'wrangler.json');
  const sinVariables = join(contexto.temporal, 'vacio.env');
  const orden: OrdenWrangler = {
    argumentos: [...argumentos, '--config', config, '--env-file', sinVariables],
    cwd: contexto.temporal,
    entorno: { ...entornoPrivado(contexto.temporal), WRANGLER_OUTPUT_FILE_PATH: ndjson },
    stdout: `${prefijo}.stdout`,
    stderr: `${prefijo}.stderr`,
    ndjson,
    plazoLecturaMs,
  };
  let status: number | null = null;
  contexto.mutacionLanzada ||= argumentos[0] === 'versions' && ['upload', 'deploy'].includes(argumentos[1] ?? '');
  try {
    status = contexto.ejecutar(orden).status;
  } catch {
    throw new ErrorVersionesCloudflare('wrangler-incierto');
  }
  if (status !== 0) {
    if (rechazoDeSubida(orden, status)) {
      throw new ErrorVersionesCloudflare('configuracion-incompatible', 'rechazado');
    }
    throw new ErrorVersionesCloudflare('wrangler-incierto');
  }
  return orden;
}
function estado(contexto: Contexto, plazoMs?: number): Deployment {
  const salida = invocar(contexto, ['deployments', 'status', '--json'], plazoMs);
  const valor = json(leerSalida(salida.stdout));
  const resultado = deploymentDe(valor);
  const { marcaOrden, operacion, anteriorDeploymentId } = contexto.solicitud;
  if (marcaOrden && (operacion === 'estado' || resultado.deploymentId !== anteriorDeploymentId)) {
    exigir(
      objeto(valor) && objeto(valor.annotations) && valor.annotations['workers/message'] === marcaOrden,
      'resultado-invalido',
    );
  }
  return resultado;
}
function subir(contexto: Contexto): { versionId: string } {
  const { solicitud } = contexto;
  const salida = invocar(contexto, [
    'versions',
    'upload',
    '--no-bundle',
    '--keep-vars',
    '--tag',
    solicitud.intencionId,
    '--message',
    solicitud.artefacto.sha256Artefacto,
  ]);
  const registro = registroNDJSON(salida.ndjson, 'version-upload', contexto.configuracion.name);
  exigir(texto(registro.version_id, UUID), 'resultado-invalido');
  return { versionId: registro.version_id };
}
function acuseDeDespliegue(salida: OrdenWrangler, nombre: unknown): string {
  try {
    const registro = registroNDJSON(salida.ndjson, 'version-deploy', nombre);
    exigir(texto(registro.deployment_id, UUID), 'acuse-invalido');
    return registro.deployment_id;
  } catch {
    throw new ErrorVersionesCloudflare('acuse-invalido');
  }
}
function desplegar(contexto: Contexto): Deployment {
  const { versionId, anteriorDeploymentId } = contexto.solicitud;
  exigir(versionId && anteriorDeploymentId, 'entrada-invalida');
  const anterior = comprobarAnterior(estado(contexto), anteriorDeploymentId, versionId);
  const marca = contexto.solicitud.marcaOrden;
  const mensaje = marca ? ['--message', marca] : [];
  const salida = invocar(contexto, ['versions', 'deploy', `${versionId}@100%`, '--yes', ...mensaje]);
  const deploymentId = acuseDeDespliegue(salida, contexto.configuracion.name);
  return confirmarDespliegue(anterior, { deploymentId, versionId }, (ms) => estado(contexto, ms), contexto.reloj);
}
function operar(contexto: Contexto): RespuestaVersionesCloudflare['resultado'] {
  switch (contexto.solicitud.operacion) {
    case 'estado':
      return estado(contexto);
    case 'subir':
      return subir(contexto);
    case 'desplegar':
      return desplegar(contexto);
    case 'versiones':
      return versionesDe(json(leerSalida(invocar(contexto, ['versions', 'list', '--json']).stdout)));
  }
}
function prepararConfiguracion(
  temporal: string,
  configuracion: Record<string, unknown>,
  solicitud: Solicitud,
  descriptor: DescriptorArtefactoCloudflare | null,
): void {
  const { ruta: artefacto } = solicitud.artefacto;
  const { servicio, operacion } = solicitud;
  const carpeta = servicio === 'principal' ? 'worker' : 'worker-cursos';
  const codigo = lstatSync(join(artefacto, carpeta, 'worker.mjs'), { throwIfNoEntry: false });
  exigir(codigo?.isFile() && !codigo.isSymbolicLink(), 'artefacto-invalido');
  let assets = configuracion.assets ? join(artefacto, 'web') : undefined;
  if (operacion === 'subir') {
    exigir(perfilCompacto(configuracion, servicio) === (descriptor?.version === 2), 'configuracion-incompatible');
    assets = descriptor ? montarAssetsDeEntrega(artefacto, temporal, servicio, descriptor) : assets;
  }
  const copia: Record<string, unknown> = {
    ...configuracion,
    main: join(artefacto, carpeta, 'worker.mjs'),
    base_dir: join(artefacto, carpeta),
  };
  if (assets) {
    copia.assets = { ...(configuracion.assets as Record<string, unknown>), directory: assets };
  }
  writeFileSync(join(temporal, 'wrangler.json'), JSON.stringify(copia), { flag: 'wx', mode: PRIVADO });
  writeFileSync(join(temporal, 'vacio.env'), '', { flag: 'wx', mode: PRIVADO });
}
function operarComprobado(contexto: Contexto): RespuestaVersionesCloudflare['resultado'] {
  try {
    const resultado = operar(contexto);
    comprobarArtefacto(contexto.solicitud);
    return resultado;
  } catch (error) {
    if (error instanceof EstadoDespliegueAtrasado) {
      comprobarArtefacto(contexto.solicitud);
    }
    if (error instanceof ErrorVersionesCloudflare) {
      throw error;
    }
    throw new ErrorVersionesCloudflare('resultado-invalido');
  }
}
export function respuestaAcotada(
  respuesta: RespuestaVersionesCloudflare,
  mutacionLanzada: boolean,
): RespuestaVersionesCloudflare {
  if (Buffer.byteLength(JSON.stringify(respuesta)) > MAX_SOLICITUD) {
    throw new ErrorVersionesCloudflare('resultado-invalido', mutacionLanzada ? 'incierto' : 'ninguno');
  }
  return respuesta;
}
function operarConEfecto(contexto: Contexto): RespuestaVersionesCloudflare['resultado'] {
  try {
    return operarComprobado(contexto);
  } catch (error) {
    if (error instanceof ErrorVersionesCloudflare && contexto.mutacionLanzada && error.efecto === 'ninguno') {
      error.efecto = 'incierto';
    }
    throw error;
  }
}
function perfilesDe(solicitud: Pick<Solicitud, 'configuracion' | 'configuracionCursos'>): PerfilEntorno {
  const principal = configuracionDe(json(leerPrivado(solicitud.configuracion, MAX_CONFIGURACION)), 'principal');
  const cursos = configuracionDe(json(leerPrivado(solicitud.configuracionCursos, MAX_CONFIGURACION)), 'cursos');
  comprobarPareja(principal, cursos);
  const cuenta = process.env.CLOUDFLARE_ACCOUNT_ID;
  exigir(!cuenta || cuenta === principal.account_id, 'configuracion-incompatible');
  return { principal, cursos };
}
function estadoSinArtefacto(
  solicitud: SolicitudSinArtefacto,
  configuracion: Record<string, unknown>,
  ejecutar: EjecutorWrangler,
): RespuestaVersionesCloudflare {
  const padre = realpathSync(tmpdir());
  exigir(!dentro(RUTAS.raiz, padre), 'entrada-invalida');
  const temporal = mkdtempSync(join(padre, 'cloudflare-versiones-'));
  chmodSync(temporal, DIRECTORIO_PRIVADO);
  try {
    const vacia = join(temporal, 'sin-artefacto');
    for (const carpeta of ['worker', 'worker-cursos', 'web']) {
      mkdirSync(join(vacia, carpeta), { recursive: true, mode: DIRECTORIO_PRIVADO });
    }
    for (const codigo of ['worker/worker.mjs', 'worker-cursos/worker.mjs']) {
      writeFileSync(join(vacia, codigo), '', { flag: 'wx', mode: PRIVADO });
    }
    const artefacto = { ruta: vacia, revisionCodigo: '', huellaPaquete: '', sha256Artefacto: '' };
    const conRuta = { ...solicitud, artefacto } as Solicitud;
    prepararConfiguracion(temporal, configuracion, conRuta, null);
    const contexto: Contexto = {
      solicitud: conRuta,
      configuracion,
      temporal,
      ejecutar,
      reloj: RELOJ,
      contador: 0,
      mutacionLanzada: false,
    };
    let resultado: Deployment;
    try {
      resultado = estado(contexto);
    } catch (error) {
      throw error instanceof ErrorVersionesCloudflare ? error : new ErrorVersionesCloudflare('resultado-invalido');
    }
    const { version, operacion, servicio, intencionId } = { ...solicitud, version: 1 as const };
    return respuestaAcotada({ version, operacion, servicio, intencionId, artefacto: null, resultado }, false);
  } finally {
    rmSync(temporal, { recursive: true, force: true });
  }
}
export function ejecutarVersionesCloudflare(
  valor: unknown,
  ejecutar: EjecutorWrangler = crearEjecutorWrangler(),
  reloj: RelojDespliegue = RELOJ,
): RespuestaVersionesCloudflare {
  const solicitud = solicitudDe(valor);
  const perfiles = perfilesDe(solicitud);
  if (solicitud.artefacto === null) {
    return estadoSinArtefacto(solicitud as SolicitudSinArtefacto, perfiles[solicitud.servicio], ejecutar);
  }
  comprobarArtefacto(solicitud);
  const { ruta: artefacto, sha256Artefacto: shaDescriptor } = solicitud.artefacto;
  const descriptor = leerDescriptorArtefactoCloudflare(join(artefacto, 'artefacto.json'), shaDescriptor);
  const configuracion = (descriptor.version === 2 ? perfilParaArtefactoCompacto(perfiles) : perfiles)[
    solicitud.servicio
  ];
  const temporal = temporalExterno(solicitud);
  chmodSync(temporal, DIRECTORIO_PRIVADO);
  try {
    prepararConfiguracion(temporal, configuracion, solicitud, descriptor);
    const contexto: Contexto = {
      solicitud,
      configuracion,
      temporal,
      ejecutar,
      reloj,
      contador: 0,
      mutacionLanzada: false,
    };
    const resultado = operarConEfecto(contexto);
    const { revisionCodigo, huellaPaquete, sha256Artefacto } = solicitud.artefacto;
    const respuesta: RespuestaVersionesCloudflare = {
      version: 1,
      operacion: solicitud.operacion,
      servicio: solicitud.servicio,
      intencionId: solicitud.intencionId,
      artefacto: { revisionCodigo, huellaPaquete, sha256Artefacto },
      resultado,
    };
    return respuestaAcotada(respuesta, contexto.mutacionLanzada);
  } finally {
    rmSync(temporal, { recursive: true, force: true });
  }
}
if (import.meta.main) {
  try {
    exigir(process.argv.length === ARGUMENTOS_CLI && ruta(process.argv[2]), 'entrada-invalida');
    const archivo = process.argv[2];
    const bytes = leerPrivado(archivo, MAX_SOLICITUD);
    const solicitud = json(bytes);
    const respuesta = conAcusePrivado(archivo, bytes, solicitud, () => ejecutarVersionesCloudflare(solicitud));
    console.log(JSON.stringify(respuesta));
  } catch (error) {
    console.log(
      JSON.stringify({
        version: 1,
        error: error instanceof ErrorVersionesCloudflare ? error.codigo : 'entrada-invalida',
        efecto: error instanceof ErrorVersionesCloudflare ? error.efecto : 'incierto',
      }),
    );
    process.exitCode = 1;
  }
}
