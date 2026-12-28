import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { FalloDeComprobacion } from './fallo-de-comprobacion.ts';

export interface EntornoFirefox {
  readonly MOZ_APP_DATA: string;
  readonly MOZ_LOCAL_APP_DATA: string;
}

export interface CarpetasFirefox {
  readonly raiz: string;
  readonly entorno: EntornoFirefox;
}

export const VARIABLES_EXCLUIDAS: readonly string[] = ['CFFIXED_USER_HOME'];

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function prepararFirefox(base: string, crearCarpeta: (ruta: string) => void = mkdirSync): CarpetasFirefox {
  if (!isAbsolute(base)) {
    throw new FalloDeComprobacion('La carpeta base de Firefox tiene que ser absoluta');
  }
  const raiz = mkdtempSync(join(realpathSync(base), 'faro-firefox-'));
  const entorno = { MOZ_APP_DATA: join(raiz, 'app'), MOZ_LOCAL_APP_DATA: join(raiz, 'cache') };
  try {
    crearCarpeta(entorno.MOZ_APP_DATA);
    crearCarpeta(entorno.MOZ_LOCAL_APP_DATA);
  } catch (error) {
    let limpieza = '';
    try {
      rmSync(raiz, { recursive: true, force: true });
    } catch (falloDeLimpieza) {
      limpieza = `; además no se puede retirar ${raiz}: ${mensaje(falloDeLimpieza)}`;
    }
    throw new FalloDeComprobacion(`No se pueden crear las carpetas de Firefox: ${mensaje(error)}${limpieza}`, {
      cause: error,
    });
  }
  return { raiz, entorno };
}

export function retirarFirefox(carpetas: CarpetasFirefox): void {
  rmSync(carpetas.raiz, { recursive: true, force: true });
}

type Desenlace<T> =
  | { readonly correcto: true; readonly valor: T }
  | { readonly correcto: false; readonly error: unknown };

export async function conFirefox<T>(
  base: string,
  tarea: (entorno: EntornoFirefox) => Promise<T>,
  retirar: (carpetas: CarpetasFirefox) => void = retirarFirefox,
  avisar: (texto: string) => void = console.error,
): Promise<T> {
  const carpetas = prepararFirefox(base);
  let desenlace: Desenlace<T>;
  try {
    desenlace = { correcto: true, valor: await tarea(carpetas.entorno) };
  } catch (error) {
    desenlace = { correcto: false, error };
  }
  let limpieza: string | undefined;
  let falloDeLimpieza: unknown;
  try {
    retirar(carpetas);
  } catch (error) {
    falloDeLimpieza = error;
    limpieza = `No se pueden retirar las carpetas de Firefox (${carpetas.raiz}): ${mensaje(error)}`;
  }
  if (!desenlace.correcto) {
    if (limpieza !== undefined) {
      avisar(limpieza);
    }
    throw desenlace.error;
  }
  if (limpieza !== undefined) {
    throw new FalloDeComprobacion(`La tarea ha terminado, pero falla la limpieza. ${limpieza}`, {
      cause: falloDeLimpieza,
    });
  }
  return desenlace.valor;
}

export function entornoHeredado(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).flatMap(([nombre, valor]) =>
      valor === undefined || VARIABLES_EXCLUIDAS.includes(nombre) ? [] : [[nombre, valor]],
    ),
  );
}

export function firefoxHeredado(entorno: NodeJS.ProcessEnv): EntornoFirefox | undefined {
  const { MOZ_APP_DATA, MOZ_LOCAL_APP_DATA } = entorno;
  const valida = (ruta: string | undefined): ruta is string =>
    ruta !== undefined && isAbsolute(ruta) && statSync(ruta, { throwIfNoEntry: false })?.isDirectory() === true;
  return valida(MOZ_APP_DATA) && valida(MOZ_LOCAL_APP_DATA) ? { MOZ_APP_DATA, MOZ_LOCAL_APP_DATA } : undefined;
}

let delProceso: CarpetasFirefox | undefined;

export function entornoParaLanzar(base: string = tmpdir()): Record<string, string> {
  const heredado = firefoxHeredado(process.env);
  if (heredado) {
    return { ...entornoHeredado(), ...heredado };
  }
  if (!delProceso) {
    const carpetas = prepararFirefox(base);
    delProceso = carpetas;
    process.once('exit', () => retirarFirefox(carpetas));
  }
  return { ...entornoHeredado(), ...delProceso.entorno };
}
