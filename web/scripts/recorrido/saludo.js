import { traducible } from '../textos.js';
import { decirFaro } from './conversacion.js';

const SALUDO = Object.freeze([traducible('recorrido.saludo.hola'), traducible('recorrido.saludo.intro')]);

export function saludar() {
  decirFaro([...SALUDO], { tipo: 'saludo', desplazar: false });
}
