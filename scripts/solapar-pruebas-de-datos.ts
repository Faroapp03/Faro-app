import { FalloDeComprobacion } from './fallo-de-comprobacion.ts';
import { PROCESOS_DE_PYTHON } from './reparto-de-pruebas-python.ts';

const MS_POR_SEGUNDO = 1000;
const CPU_AMPLIA = 8;
const RAM_AMPLIA = 12_884_901_888;
const DISCO_AMPLIO = 8_589_934_592;
const PERFIL_AMPLIO = { node: 4, python: 6 } as const;
const PERFIL_BASE = { node: 2, python: PROCESOS_DE_PYTHON } as const;

export function presupuestoDeDatos(cpu: number, memoriaDisponible: number, discoDisponible: number) {
  const plazas =
    cpu >= CPU_AMPLIA && memoriaDisponible >= RAM_AMPLIA && discoDisponible >= DISCO_AMPLIO
      ? PERFIL_AMPLIO
      : PERFIL_BASE;
  return { ...plazas, adelantar: cpu >= PROCESOS_DE_PYTHON };
}

export const MODULOS_CON_INSTALACION_PROPIA: ReadonlySet<string> = new Set([
  'plataforma_datos.orquestacion.pruebas.test_actualizacion_por_modulos',
  'plataforma_datos.cursos.pruebas.test_ciber_bajas',
  'plataforma_datos.orquestacion.pruebas.test_ensayo_circuito',
]);

function alCerrar(proceso: Promise<unknown>): Promise<void> {
  return proceso.then(
    () => undefined,
    () => undefined,
  );
}

export async function ejecutarLotesConUnaPlazaOcupada<T>(
  lotes: readonly T[],
  plazas: number,
  ejecutar: (lote: T, indice: number) => Promise<string>,
  ocupada?: Promise<void>,
): Promise<PromiseSettledResult<string>[]> {
  if (!Number.isSafeInteger(plazas) || plazas < 1) {
    throw new Error('El reparto exige al menos una plaza de Python');
  }
  const resultados: PromiseSettledResult<string>[] = [];
  const pendientes = lotes.entries();
  const atender = async (): Promise<void> => {
    for (const [indice, lote] of pendientes) {
      try {
        resultados[indice] = { status: 'fulfilled', value: await ejecutar(lote, indice) };
      } catch (reason) {
        resultados[indice] = { status: 'rejected', reason };
      }
    }
  };
  const trabajadores = Array.from({ length: Math.min(ocupada ? plazas - 1 : plazas, lotes.length) }, atender);
  if (ocupada && lotes.length >= plazas) {
    trabajadores.push(Promise.race([ocupada, ...trabajadores]).then(atender));
  }
  await Promise.all(trabajadores);
  return resultados;
}

export interface PlazaAdelantada {
  readonly cierre: Promise<void>;
  readonly modulos: readonly string[];
  readonly segundosTranscurridos: number;
}

export function segundosPendientes(
  plaza: PlazaAdelantada | undefined,
  segundos: Readonly<Record<string, number>>,
): number {
  if (!plaza) {
    return 0;
  }
  const medidos = plaza.modulos.reduce((suma, modulo) => suma + (segundos[modulo] ?? 0), 0);
  return Math.max(0, medidos - plaza.segundosTranscurridos);
}

export function plazoRestante(plazoMs: number, transcurridoMs: number, nombre: string): number {
  const restante = Math.ceil(plazoMs - transcurridoMs);
  if (!(restante >= 1)) {
    throw new FalloDeComprobacion(`${nombre}: no llega a empezar dentro del plazo de ${plazoMs} ms de su etapa`);
  }
  return Math.min(restante, plazoMs);
}

export async function ejecutarUnidadesDeDatos(
  modulos: readonly string[],
  presupuesto: ReturnType<typeof presupuestoDeDatos>,
  comprobarNode: () => Promise<void>,
  comprobarPython: (modulos: readonly string[], procesos: number, ocupada?: PlazaAdelantada) => Promise<number>,
): Promise<void> {
  const tempranos = modulos.filter((modulo) => MODULOS_CON_INSTALACION_PROPIA.has(modulo));
  if (!presupuesto.adelantar || !tempranos.length) {
    await comprobarNode();
    await comprobarPython(modulos, presupuesto.python);
    return;
  }

  const resto = modulos.filter((modulo) => !MODULOS_CON_INSTALACION_PROPIA.has(modulo));
  const inicio = performance.now();
  const adelantado = comprobarPython(tempranos, 1);
  let sigueOcupada = true;
  const cierre = alCerrar(adelantado).then(() => {
    sigueOcupada = false;
  });
  const nodosYModulosRestantes = async (): Promise<void> => {
    await comprobarNode();
    if (resto.length) {
      const segundosTranscurridos = (performance.now() - inicio) / MS_POR_SEGUNDO;
      const plaza = sigueOcupada ? { cierre, modulos: tempranos, segundosTranscurridos } : undefined;
      await comprobarPython(resto, presupuesto.python, plaza);
    }
  };
  const [principal, aislado] = await Promise.allSettled([nodosYModulosRestantes(), adelantado]);
  if (principal.status === 'rejected') {
    if (aislado.status === 'rejected') {
      const texto = (causa: unknown): string => (causa instanceof Error ? causa.message : String(causa));
      throw new FalloDeComprobacion(
        `${texto(principal.reason)}\n\nPruebas Python adelantadas:\n${texto(aislado.reason)}`,
        {
          cause: principal.reason,
          codigo: principal.reason instanceof FalloDeComprobacion ? principal.reason.codigo : undefined,
        },
      );
    }
    throw principal.reason;
  }
  if (aislado.status === 'rejected') {
    throw aislado.reason;
  }
}
