import { Worker } from 'node:worker_threads';
import {
  crearPuertaEnTrabajador,
  type LanzarTrabajador,
  type PuertaConTrabajador,
  type TiemposDeLaPuerta,
} from '../motor-de-cursos.ts';
import type { MensajeDelTrabajador } from '../operaciones-de-cursos.ts';

const TRABAJADOR = new URL('./trabajador-de-cursos.ts', import.meta.url);

export interface OpcionesDeLaPuertaNode extends TiemposDeLaPuerta {
  readonly moduloDelTrabajador?: string;
}

export function lanzadorNode(modulo?: string): LanzarTrabajador {
  return (avisos) => {
    const trabajador = new Worker(TRABAJADOR, { workerData: modulo === undefined ? {} : { modulo } });
    trabajador.on('message', (mensaje: MensajeDelTrabajador) => avisos.mensaje(mensaje));
    trabajador.on('error', (error) =>
      avisos.caido(error instanceof Error ? `${error.name}: ${error.message}` : String(error)),
    );
    trabajador.on('messageerror', (error) => avisos.caido(`mensaje ilegible: ${error.message}`));
    trabajador.on('exit', (codigo) => avisos.caido(`ha terminado con el código ${codigo}`));
    trabajador.unref();
    return {
      enviar: (mensaje) => trabajador.postMessage(mensaje),
      terminar: () => {
        trabajador.removeAllListeners('exit');
        void trabajador.terminate();
      },
    };
  };
}

export function crearPuertaDeCursosNode({
  moduloDelTrabajador,
  ...opciones
}: OpcionesDeLaPuertaNode = {}): PuertaConTrabajador {
  return crearPuertaEnTrabajador(lanzadorNode(moduloDelTrabajador), opciones);
}
