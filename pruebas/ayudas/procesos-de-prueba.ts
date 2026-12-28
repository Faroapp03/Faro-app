import { appendFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { listarConPs, type Proceso } from '../../scripts/detener-arbol.ts';

const PRIMER_PID_SENALABLE = 2;

function pidAnotable(pid: unknown): pid is number {
  return Number.isSafeInteger(pid) && (pid as number) >= PRIMER_PID_SENALABLE;
}

function pidSenalable(pid: unknown): pid is number {
  return pidAnotable(pid) && pid !== process.pid;
}

export function escribirIdentidades(archivo: string, pids: readonly number[]): Proceso[] {
  const tabla = listarConPs();
  const vistos = pids.map((pid) => {
    const visto = pidAnotable(pid) ? tabla.get(pid) : undefined;
    if (!visto || visto.terminado) {
      throw new Error(`el proceso ${pid} no está vivo o no es anotable: su identidad no se puede anotar`);
    }
    return visto;
  });
  writeFileSync(`${archivo}.tmp`, JSON.stringify(vistos));
  renameSync(`${archivo}.tmp`, archivo);
  return vistos;
}

function esIdentidad(valor: unknown): valor is Proceso {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const { pid, pgid, inicio } = valor as Record<string, unknown>;
  return pidSenalable(pid) && Number.isSafeInteger(pgid) && typeof inicio === 'string' && inicio !== '';
}

export async function leerIdentidades(archivo: string): Promise<Proceso[] | undefined> {
  let texto: string;
  try {
    texto = await readFile(archivo, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
  const vistos: unknown = JSON.parse(texto);
  if (!Array.isArray(vistos) || !vistos.every(esIdentidad)) {
    throw new Error(`${archivo} no contiene identidades de procesos señalables`);
  }
  return vistos;
}

export function terminarSiSiguen(vistos: readonly Proceso[]): void {
  const tabla = listarConPs();
  for (const visto of vistos) {
    const actual = tabla.get(visto.pid);
    if (pidSenalable(visto.pid) && actual && !actual.terminado && actual.inicio === visto.inicio) {
      try {
        process.kill(visto.pid, 'SIGKILL');
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
          throw error;
        }
      }
    }
  }
}

export async function terminarLoAnotado(archivo: string, descripcion: string): Promise<void> {
  const vistos = await leerIdentidades(archivo);
  if (vistos === undefined) {
    throw new Error(`${descripcion} no anotó la identidad de sus procesos: no se ha señalado ninguno`);
  }
  terminarSiSiguen(vistos);
}

export async function limpiarEnOrden(pasos: readonly (() => unknown)[]): Promise<void> {
  const fallos: unknown[] = [];
  for (const paso of pasos) {
    try {
      await paso();
    } catch (error) {
      fallos.push(error);
    }
  }
  if (fallos.length === 1) {
    throw fallos[0];
  }
  if (fallos.length > 1) {
    const motivos = fallos.map((fallo) => (fallo instanceof Error ? fallo.message : String(fallo)));
    throw new AggregateError(fallos, `la limpieza falló en ${fallos.length} pasos: ${motivos.join('; ')}`);
  }
}

const GRACIA_POR_OMISION_MS = 250;
const ESPERA_TRAS_SIGKILL_MS = 3000;
const PAUSA_DE_COMPROBACION_MS = 20;

export function registrarProceso(archivo: string, pid: number | undefined): void {
  if (!pidAnotable(pid)) {
    throw new Error(`el PID ${String(pid)} no es anotable en el registro de procesos`);
  }
  appendFileSync(archivo, `${pid}\n`);
}

export function leerRegistro(archivo: string): number[] {
  let texto: string;
  try {
    texto = readFileSync(archivo, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  return pidsDeLineas(texto.split('\n'));
}

export function pidsDeLineas(lineas: readonly string[]): number[] {
  const pids = lineas.filter((linea) => /^\d+$/u.test(linea)).map(Number);
  return [...new Set(pids)].filter(pidSenalable);
}

function existe(pid: number): boolean {
  for (const destino of [-pid, pid]) {
    try {
      process.kill(destino, 0);
      return true;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
        return true;
      }
    }
  }
  return false;
}

export function gruposVivos(pids: readonly number[]): number[] {
  return pids.filter((pid) => pidSenalable(pid) && existe(pid));
}

function senalarGrupos(pids: readonly number[], senal: NodeJS.Signals): void {
  for (const pid of pids) {
    for (const destino of [-pid, pid]) {
      try {
        process.kill(destino, senal);
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
          throw error;
        }
      }
    }
  }
}

async function esperarQueDesaparezcan(pids: readonly number[], ms: number): Promise<number[]> {
  const limite = Date.now() + ms;
  let quedan = gruposVivos(pids);
  while (quedan.length && Date.now() < limite) {
    await new Promise((ok) => setTimeout(ok, PAUSA_DE_COMPROBACION_MS));
    quedan = gruposVivos(pids);
  }
  return quedan;
}

export async function terminarGrupos(pids: readonly number[], graciaMs = GRACIA_POR_OMISION_MS): Promise<number[]> {
  const senalables = pids.filter(pidSenalable);
  senalarGrupos(senalables, 'SIGTERM');
  const resistentes = await esperarQueDesaparezcan(senalables, graciaMs);
  senalarGrupos(resistentes, 'SIGKILL');
  return esperarQueDesaparezcan(resistentes, ESPERA_TRAS_SIGKILL_MS);
}
