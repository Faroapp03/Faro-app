import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export interface Proceso {
  readonly pid: number;
  readonly ppid: number;
  readonly pgid: number;
  readonly inicio: string;
  readonly terminado: boolean;
}

export type TablaDeProcesos = ReadonlyMap<number, Proceso>;

export type ListarProcesos = () => TablaDeProcesos;

export interface OpcionesDeDetencion {
  readonly listar?: ListarProcesos;
  readonly esperaMs?: number;
  readonly raizTerminada?: () => boolean;
  readonly inicioEstable?: (pid: number) => string | undefined;
}

const ESPERA_TRAS_SENAL_MS = 1000;
const PAUSA_DE_COMPROBACION_MS = 25;
const PLAZO_DE_PS_MS = 5000;
const MAX_SALIDA_DE_PS = 16_777_216;
const LINEA_DE_PS = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)(?:\s+(\S.*?))?\s*$/;
const POSICION_DEL_INICIO_EN_STAT = 19;
const PRIMER_PID_SENALABLE = 2;
const RONDAS_DE_SIGKILL = 2;

export function listarConPs(): TablaDeProcesos {
  const consulta = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,pgid=,stat=,lstart='], {
    encoding: 'utf8',
    timeout: PLAZO_DE_PS_MS,
    maxBuffer: MAX_SALIDA_DE_PS,
    env: { ...process.env, LC_ALL: 'C' },
  });
  if (consulta.error) {
    throw new Error(`ps no se puede ejecutar (${consulta.error.message})`);
  }
  if (consulta.signal !== null || consulta.status !== 0) {
    throw new Error(
      `ps termina con ${consulta.signal === null ? `código ${consulta.status}` : `señal ${consulta.signal}`}`,
    );
  }
  const tabla = new Map(interpretarPs(consulta.stdout));
  tabla.delete(consulta.pid);
  return tabla;
}

export function interpretarPs(salida: string): TablaDeProcesos {
  const tabla = new Map<number, Proceso>();
  for (const linea of salida.split('\n')) {
    if (!linea.trim()) {
      continue;
    }
    const partes = LINEA_DE_PS.exec(linea);
    const terminado = partes?.[4]?.startsWith('Z') === true;
    if (!partes || (partes[5] === undefined && !terminado)) {
      throw new Error(`ps devuelve una línea sin el formato esperado: «${linea.trim()}»`);
    }
    const [pid, ppid, pgid] = [partes[1], partes[2], partes[3]].map(Number) as [number, number, number];
    tabla.set(pid, { pid, ppid, pgid, inicio: partes[5] ?? '', terminado });
  }
  if (!tabla.has(process.pid)) {
    throw new Error('ps no incluye el propio proceso de la verificación');
  }
  return tabla;
}

export function inicioDeProcStat(texto: string): string | undefined {
  const cierre = texto.lastIndexOf(')');
  const campo =
    cierre < 0
      ? undefined
      : texto
          .slice(cierre + 1)
          .trim()
          .split(/\s+/u)[POSICION_DEL_INICIO_EN_STAT];
  return campo !== undefined && /^\d+$/u.test(campo) ? campo : undefined;
}

function leerInicioEstable(pid: number): string | undefined {
  try {
    return inicioDeProcStat(readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return undefined;
  }
}

interface Guardado {
  readonly proceso: Proceso;
  readonly estable: string | undefined;
}

interface Arbol {
  readonly conocidos: Map<number, Guardado>;
  readonly grupos: Set<number>;
  readonly propio: number;
  readonly inicioEstable: (pid: number) => string | undefined;
  readonly dudosos: Map<number, string>;
}

function guardar(arbol: Arbol, proceso: Proceso): void {
  arbol.conocidos.set(proceso.pid, { proceso, estable: arbol.inicioEstable(proceso.pid) });
  if (proceso.pgid !== arbol.propio && proceso.pgid >= PRIMER_PID_SENALABLE) {
    arbol.grupos.add(proceso.pgid);
  }
}

function mismoProceso(arbol: Arbol, guardado: Guardado, actual: Proceso): boolean {
  const estable = guardado.estable === undefined ? undefined : arbol.inicioEstable(actual.pid);
  if (estable !== undefined) {
    return estable === guardado.estable;
  }
  if (actual.inicio === guardado.proceso.inicio) {
    return true;
  }
  if (actual.pgid === guardado.proceso.pgid && actual.ppid === guardado.proceso.ppid) {
    arbol.dudosos.set(actual.pid, `${guardado.proceso.inicio} → ${actual.inicio}`);
  }
  return false;
}

function verificado(arbol: Arbol, tabla: TablaDeProcesos, pid: number): Proceso | undefined {
  const guardado = arbol.conocidos.get(pid);
  const actual = tabla.get(pid);
  if (!guardado || !actual || actual.terminado || !mismoProceso(arbol, guardado, actual)) {
    return undefined;
  }
  if (actual.pgid !== guardado.proceso.pgid) {
    arbol.conocidos.set(pid, { proceso: actual, estable: guardado.estable });
    if (actual.pgid !== arbol.propio && actual.pgid >= PRIMER_PID_SENALABLE) {
      arbol.grupos.add(actual.pgid);
    }
  }
  return actual;
}

function gruposFiables(arbol: Arbol, tabla: TablaDeProcesos): Set<number> {
  return new Set(
    [...arbol.grupos].filter((grupo) => {
      const lider = tabla.get(grupo);
      return !lider || lider.terminado || verificado(arbol, tabla, grupo) !== undefined;
    }),
  );
}

function incorporar(arbol: Arbol, tabla: TablaDeProcesos, fiables: Set<number>, proceso: Proceso): boolean {
  const senalable = !proceso.terminado && proceso.pid >= PRIMER_PID_SENALABLE && proceso.pid !== process.pid;
  const delArbol = verificado(arbol, tabla, proceso.ppid) !== undefined || fiables.has(proceso.pgid);
  if (!senalable || !delArbol || arbol.conocidos.has(proceso.pid)) {
    return false;
  }
  guardar(arbol, proceso);
  if (arbol.grupos.has(proceso.pgid)) {
    fiables.add(proceso.pgid);
  }
  return true;
}

function ampliar(arbol: Arbol, tabla: TablaDeProcesos): void {
  for (const pid of arbol.conocidos.keys()) {
    verificado(arbol, tabla, pid);
  }
  const fiables = gruposFiables(arbol, tabla);
  let crece = true;
  while (crece) {
    crece = false;
    for (const proceso of tabla.values()) {
      crece = incorporar(arbol, tabla, fiables, proceso) || crece;
    }
  }
}

function vivos(arbol: Arbol, tabla: TablaDeProcesos): number[] {
  return [...arbol.conocidos.keys()].filter((pid) => verificado(arbol, tabla, pid)).sort((a, b) => a - b);
}

function enviar(destino: number, senal: NodeJS.Signals, descripcion: string, problemas: string[]): void {
  try {
    process.kill(destino, senal);
  } catch (error) {
    const codigo = error instanceof Error && 'code' in error ? error.code : undefined;
    if (codigo !== 'ESRCH') {
      problemas.push(`no se puede enviar ${senal} a ${descripcion} (${String(codigo ?? error)})`);
    }
  }
}

function senalarVerificados(arbol: Arbol, tabla: TablaDeProcesos, senal: NodeJS.Signals, problemas: string[]): void {
  const conMiembros = new Set([...tabla.values()].filter((p) => !p.terminado).map((p) => p.pgid));
  for (const grupo of gruposFiables(arbol, tabla)) {
    if (conMiembros.has(grupo)) {
      enviar(-grupo, senal, `el grupo ${grupo}`, problemas);
    }
  }
  for (const pid of vivos(arbol, tabla)) {
    enviar(pid, senal, `el proceso ${pid}`, problemas);
  }
}

async function esperarFin(listar: ListarProcesos, arbol: Arbol, esperaMs: number): Promise<TablaDeProcesos> {
  const limite = Date.now() + esperaMs;
  let tabla = listar();
  while (vivos(arbol, tabla).length && Date.now() < limite) {
    await new Promise((resolver) => setTimeout(resolver, PAUSA_DE_COMPROBACION_MS));
    tabla = listar();
  }
  return tabla;
}

function arbolInicial(
  raiz: number,
  tabla: TablaDeProcesos,
  { raizTerminada, inicioEstable }: Required<Pick<OpcionesDeDetencion, 'raizTerminada' | 'inicioEstable'>>,
): Arbol {
  const propio = tabla.get(process.pid)?.pgid ?? -1;
  const arbol: Arbol = { conocidos: new Map(), grupos: new Set(), propio, inicioEstable, dudosos: new Map() };
  if (raiz >= PRIMER_PID_SENALABLE && raiz !== propio) {
    arbol.grupos.add(raiz);
  }
  const principal = tabla.get(raiz);
  if (!raizTerminada() && principal && !principal.terminado && raiz !== process.pid) {
    guardar(arbol, principal);
  }
  ampliar(arbol, tabla);
  return arbol;
}

interface Detencion {
  readonly arbol: Arbol;
  ultima: TablaDeProcesos;
  readonly listar: ListarProcesos;
  readonly esperaMs: number;
  readonly problemas: string[];
}

async function rondasDeSigkill(detencion: Detencion): Promise<void> {
  const { arbol, listar, esperaMs, problemas } = detencion;
  for (let ronda = 0; ronda < RONDAS_DE_SIGKILL; ronda += 1) {
    ampliar(arbol, detencion.ultima);
    if (!vivos(arbol, detencion.ultima).length) {
      return;
    }
    senalarVerificados(arbol, detencion.ultima, 'SIGKILL', problemas);
    detencion.ultima = await esperarFin(listar, arbol, esperaMs);
  }
}

function informar(arbol: Arbol, tabla: TablaDeProcesos, problemas: string[]): void {
  ampliar(arbol, tabla);
  const quedan = vivos(arbol, tabla);
  if (quedan.length) {
    problemas.push(`siguen vivos los procesos ${quedan.join(', ')} del paso tras SIGTERM y SIGKILL`);
  }
  for (const [pid, cambio] of arbol.dudosos) {
    problemas.push(
      `el proceso ${pid} conserva su grupo y su padre pero cambió su hora de inicio (${cambio}); no se ha señalado`,
    );
  }
}

function raizSinRecoger(raizTerminada: () => boolean, problemas: string[]): boolean {
  try {
    return !raizTerminada();
  } catch (error) {
    problemas.push(
      `no se sabe si el proceso principal del paso sigue sin recoger, así que no se señala: ${error instanceof Error ? error.message : String(error)}`,
    );
    return false;
  }
}

export async function detenerArbol(raiz: number, opciones: OpcionesDeDetencion = {}): Promise<readonly string[]> {
  const { listar = listarConPs, esperaMs = ESPERA_TRAS_SENAL_MS, raizTerminada = () => false } = opciones;
  const inicioEstable = opciones.inicioEstable ?? (process.platform === 'linux' ? leerInicioEstable : () => undefined);
  const problemas: string[] = [];
  let detencion: Detencion | undefined;
  try {
    const inicial = listar();
    const arbol = arbolInicial(raiz, inicial, { raizTerminada, inicioEstable });
    detencion = { arbol, ultima: inicial, listar, esperaMs, problemas };
    senalarVerificados(arbol, inicial, 'SIGTERM', problemas);
    detencion.ultima = await esperarFin(listar, arbol, esperaMs);
    await rondasDeSigkill(detencion);
    informar(arbol, detencion.ultima, problemas);
  } catch (error) {
    if (detencion) {
      senalarVerificados(detencion.arbol, detencion.ultima, 'SIGKILL', problemas);
    } else if (raiz >= PRIMER_PID_SENALABLE && raiz !== process.pid && raizSinRecoger(raizTerminada, problemas)) {
      enviar(-raiz, 'SIGKILL', `el grupo ${raiz}`, problemas);
      enviar(raiz, 'SIGKILL', `el proceso ${raiz}`, problemas);
    }
    problemas.push(
      `no se puede comprobar el árbol de procesos del paso: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return problemas;
}
