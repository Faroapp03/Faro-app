import { parentPort, workerData } from 'node:worker_threads';
import type { MensajeAlTrabajador } from '../operaciones-de-cursos.ts';
import { iniciarTrabajadorDeCursos } from '../trabajador-de-cursos.ts';

const MOTOR = new URL('../../../motores/cursos/src/index.ts', import.meta.url).href;

const puerto = parentPort;
if (puerto === null) {
  throw new Error('plataforma/node/trabajador-de-cursos.ts solo corre como trabajador (worker_threads)');
}
const modulo =
  typeof workerData === 'object' && workerData !== null && typeof workerData.modulo === 'string'
    ? workerData.modulo
    : MOTOR;
const atender = iniciarTrabajadorDeCursos({
  importar: () => import(modulo),
  enviar: (mensaje) => puerto.postMessage(mensaje),
});
let cola = Promise.resolve();
puerto.on('message', (mensaje: MensajeAlTrabajador) => {
  cola = cola.then(() => atender(mensaje));
});
