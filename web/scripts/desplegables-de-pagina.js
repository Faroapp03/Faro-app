import { abrirDesplegablesAlImprimir, abrirDesplegablesAlSeguirEnlaces } from './desplegables.js';

const desplegables = [...document.querySelectorAll('details.desplegable')].filter(
  (elemento) => elemento instanceof HTMLElement,
);
if (desplegables.length > 0) {
  abrirDesplegablesAlSeguirEnlaces(desplegables);
  abrirDesplegablesAlImprimir(desplegables);
}
