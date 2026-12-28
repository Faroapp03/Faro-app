import { crearPuertaEnTrabajador, type LanzarTrabajador, type PuertaDelMotor } from '../motor-de-cursos.ts';
import type { MensajeDelTrabajador } from '../operaciones-de-cursos.ts';

export interface WorkerDeCursos {
  postMessage(mensaje: unknown): void;
  terminate(): void;
  addEventListener(
    tipo: 'message' | 'error' | 'messageerror',
    escuchar: (evento: { readonly data?: unknown; readonly message?: string; preventDefault(): void }) => void,
  ): void;
}

export type CrearWorkerDeCursos = () => WorkerDeCursos;

function lanzadorWeb(crear: CrearWorkerDeCursos): LanzarTrabajador {
  return (avisos) => {
    const trabajador = crear();
    trabajador.addEventListener('message', (evento) => avisos.mensaje(evento.data as MensajeDelTrabajador));
    trabajador.addEventListener('error', (evento) => {
      evento.preventDefault();
      avisos.caido(evento.message || 'error del Worker');
    });
    trabajador.addEventListener('messageerror', () => avisos.caido('mensaje ilegible'));
    return {
      enviar: (mensaje) => trabajador.postMessage(mensaje),
      terminar: () => trabajador.terminate(),
    };
  };
}

export function crearPuertaDeCursosWeb(crear: CrearWorkerDeCursos): PuertaDelMotor {
  return crearPuertaEnTrabajador(lanzadorWeb(crear));
}
