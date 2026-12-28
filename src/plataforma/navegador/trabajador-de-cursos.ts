import type { MensajeAlTrabajador, MensajeDelTrabajador } from '../operaciones-de-cursos.ts';
import { iniciarTrabajadorDeCursos } from '../trabajador-de-cursos.ts';

const ambito = globalThis as unknown as {
  postMessage(mensaje: MensajeDelTrabajador): void;
  addEventListener(tipo: 'message', escuchar: (evento: { readonly data: MensajeAlTrabajador }) => void): void;
};

const atender = iniciarTrabajadorDeCursos({
  importar: () => import('../../../motores/cursos/src/index.ts'),
  enviar: (mensaje) => ambito.postMessage(mensaje),
});
let cola = Promise.resolve();
ambito.addEventListener('message', (evento) => {
  cola = cola.then(() => atender(evento.data));
});
