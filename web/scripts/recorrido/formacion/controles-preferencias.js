import { crear } from '../../dom.js';
import { escribir } from '../../idioma.js';
import { traducible } from '../../textos.js';

/** @param {string} clave */
export const t = (clave) => traducible(`formacion.${clave}`);

/** @param {HTMLInputElement} input @param {import('../../textos.js').Parte} rotulo */
export function tarjetaPreferencia(input, rotulo) {
  const tarjeta = crear('label', { className: 'rc-opcion' }, input, escribir(crear('strong'), rotulo));
  if (input.id) {
    tarjeta.htmlFor = input.id;
  }
  return tarjeta;
}
