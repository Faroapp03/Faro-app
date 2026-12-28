import { prepararHojaParaImprimir } from './documento-hoja.js';

const CLASES_DE_IMPRESION = Object.freeze({
  informe: 'imprimir-informe',
  hoja: 'imprimir-hoja',
  'los-dos': 'imprimir-los-dos',
});

/** @typedef {keyof typeof CLASES_DE_IMPRESION} QueSeImprime */

/** @returns {void} */
function quitarClasesDeImpresion() {
  document.documentElement.classList.remove(...Object.values(CLASES_DE_IMPRESION));
}

/**
 * @param {QueSeImprime} que
 * @returns {void}
 */
export function imprimir(que) {
  quitarClasesDeImpresion();
  document.documentElement.classList.add(CLASES_DE_IMPRESION[que]);
  if (que !== 'informe' && !prepararHojaParaImprimir()) {
    quitarClasesDeImpresion();
    return;
  }
  window.addEventListener('afterprint', quitarClasesDeImpresion, { once: true });
  window.print();
}

/**
 * @returns {QueSeImprime | null}
 */
function vistaAbierta() {
  if (document.querySelector('#paso-4[data-vista="hoja"] .hd')) {
    return 'hoja';
  }
  const paso = document.getElementById('paso-4');
  return paso && !paso.hidden && !paso.dataset.vista && paso.querySelector('#informe .informe-breve')
    ? 'informe'
    : null;
}

function comprobarAntesDeImprimir() {
  const raiz = document.documentElement;
  const explicita = Object.values(CLASES_DE_IMPRESION).some((clase) => raiz.classList.contains(clase));
  const vista = explicita ? null : vistaAbierta();
  if (vista) {
    raiz.classList.add(CLASES_DE_IMPRESION[vista]);
  }
  if (raiz.classList.contains(CLASES_DE_IMPRESION.hoja) || raiz.classList.contains(CLASES_DE_IMPRESION['los-dos'])) {
    prepararHojaParaImprimir();
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('beforeprint', comprobarAntesDeImprimir);
  window.addEventListener('afterprint', quitarClasesDeImpresion);
}
