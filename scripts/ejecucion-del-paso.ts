import { type ChildProcess, spawn } from 'node:child_process';
import { detenerArbol } from './detener-arbol.ts';
import { FalloDeComprobacion } from './fallo-de-comprobacion.ts';

const MAX_SALIDA_CARACTERES = 1_048_576;
const CODIGO_EXITO = 0;

export interface Paso {
  readonly nombre: string;
  readonly comando: string;
  readonly argumentos: readonly string[];
  readonly diagnosticosSeparados?: boolean;
  readonly entorno?: Readonly<Record<string, string>>;
  readonly excluir?: readonly string[];
}

interface Ejecucion {
  salida: string;
  diagnosticos: string;
  fallo: Error | null;
  limpieza: Promise<readonly string[]> | null;
  salidaAbierta: boolean;
  alDetener: () => void;
}

const ESPERA_DEL_CIERRE_MS = 1000;
const SALIDA_ABIERTA =
  'Limpieza de los procesos del paso: la salida del paso sigue abierta tras la limpieza (la conserva un proceso que no ' +
  'se encontró); se ha cerrado desde la verificación.';

function detenerPaso(proceso: ChildProcess, estado: Ejecucion): void {
  if (proceso.pid !== undefined && estado.limpieza === null) {
    estado.limpieza = detenerArbol(proceso.pid, {
      raizTerminada: () => proceso.exitCode !== null || proceso.signalCode !== null,
    });
    estado.alDetener();
  }
}

function recogerSalida(proceso: ChildProcess, estado: Ejecucion, separar: boolean): void {
  proceso.stdout?.setEncoding('utf8');
  proceso.stderr?.setEncoding('utf8');
  const recoger = (texto: string, campo: 'salida' | 'diagnosticos'): void => {
    if (estado.fallo) {
      return;
    }
    if (estado.salida.length + estado.diagnosticos.length + texto.length > MAX_SALIDA_CARACTERES) {
      estado.fallo ??= new FalloDeComprobacion('La salida supera el límite de la comprobación');
      detenerPaso(proceso, estado);
      return;
    }
    estado[campo] += texto;
  };
  proceso.stdout?.on('data', (texto: string) => recoger(texto, 'salida'));
  proceso.stderr?.on('data', (texto: string) => recoger(texto, separar ? 'diagnosticos' : 'salida'));
}

function falloDelCierre(paso: Paso, codigo: number | null, senal: NodeJS.Signals | null): Error | null {
  if (senal) {
    return new FalloDeComprobacion(`${paso.nombre}: termina por señal ${senal}`);
  }
  if (codigo !== CODIGO_EXITO) {
    return new FalloDeComprobacion(`${paso.nombre}: termina con código ${codigo ?? 'ausente'}`, {
      codigo: codigo ?? undefined,
    });
  }
  return null;
}

function vigilarInterrupciones(proceso: ChildProcess, estado: Ejecucion): () => void {
  const interrumpir = (senal: NodeJS.Signals): void => {
    estado.fallo ??= new FalloDeComprobacion(`Comprobación interrumpida por ${senal}`);
    detenerPaso(proceso, estado);
  };
  const alInterrumpir = (): void => interrumpir('SIGINT');
  const alTerminar = (): void => interrumpir('SIGTERM');
  process.on('SIGINT', alInterrumpir);
  process.on('SIGTERM', alTerminar);
  return () => {
    process.off('SIGINT', alInterrumpir);
    process.off('SIGTERM', alTerminar);
  };
}

async function resultadoDelCierre(
  paso: Paso,
  estado: Ejecucion,
  codigo: number | null,
  senal: NodeJS.Signals | null,
): Promise<string> {
  const pendientesDeLimpieza = (await estado.limpieza) ?? [];
  const fallo = estado.fallo ?? falloDelCierre(paso, codigo, senal);
  if (fallo) {
    const codigoDelPaso = fallo instanceof FalloDeComprobacion ? fallo.codigo : undefined;
    const limpieza = pendientesDeLimpieza
      .map((problema) => `\nLimpieza de los procesos del paso: ${problema}.`)
      .join('');
    const abierta = estado.salidaAbierta ? `\n${SALIDA_ABIERTA}` : '';
    throw new FalloDeComprobacion(
      `${fallo.message}${limpieza}${abierta}\n${estado.salida}${estado.diagnosticos}`.trim(),
      {
        cause: fallo,
        codigo: codigoDelPaso,
      },
    );
  }
  if (estado.diagnosticos) {
    process.stderr.write(estado.diagnosticos);
  }
  return estado.salida;
}

function esperarCierre(proceso: ChildProcess, paso: Paso, plazoMs: number): Promise<string> {
  let acabar: (codigo: number | null, senal: NodeJS.Signals | null) => void = () => undefined;
  let acabado = false;
  let vigiaDelCierre: ReturnType<typeof setTimeout> | undefined;
  const estado: Ejecucion = {
    salida: '',
    diagnosticos: '',
    fallo: null,
    limpieza: null,
    salidaAbierta: false,
    alDetener: () => {
      void estado.limpieza?.then(() => {
        if (acabado) {
          return;
        }
        vigiaDelCierre = setTimeout(() => {
          estado.salidaAbierta = true;
          proceso.stdout?.destroy();
          proceso.stderr?.destroy();
          acabar(null, null);
        }, ESPERA_DEL_CIERRE_MS);
      });
    },
  };
  recogerSalida(proceso, estado, paso.diagnosticosSeparados === true);
  const retirarInterrupciones = vigilarInterrupciones(proceso, estado);
  return new Promise((resolver, rechazar) => {
    const temporizador = setTimeout(() => {
      estado.fallo ??= new FalloDeComprobacion(`${paso.nombre}: supera el plazo de ${plazoMs} ms`);
      detenerPaso(proceso, estado);
    }, plazoMs);
    acabar = (codigo, senal) => {
      if (acabado) {
        return;
      }
      acabado = true;
      clearTimeout(temporizador);
      clearTimeout(vigiaDelCierre);
      resultadoDelCierre(paso, estado, codigo, senal).finally(retirarInterrupciones).then(resolver, rechazar);
    };
    proceso.once('error', (error: Error) => {
      estado.fallo ??= new FalloDeComprobacion(`${paso.nombre}: no se puede ejecutar (${error.message})`, {
        cause: error,
      });
    });
    proceso.once('close', (codigo, senal) => acabar(codigo, senal));
  });
}

export function ejecutarPaso(paso: Paso, raiz: string, plazoMs: number): Promise<string> {
  if (process.platform !== 'darwin' && process.platform !== 'linux') {
    throw new FalloDeComprobacion('La comprobación de grupos de procesos admite macOS y Linux');
  }
  if (!Number.isSafeInteger(plazoMs) || plazoMs <= 0) {
    throw new FalloDeComprobacion('El plazo tiene que ser un entero positivo en milisegundos');
  }
  const proceso = spawn(paso.comando, [...paso.argumentos], {
    cwd: raiz,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          ([nombre]) => nombre !== 'NODE_TEST_CONTEXT' && !paso.excluir?.includes(nombre),
        ),
      ),
      ...paso.entorno,
    },
  });
  return esperarCierre(proceso, paso, plazoMs);
}
