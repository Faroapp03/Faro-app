export const CANAL_DE_BORRADO = 'faro-borrar';
const MENSAJE_DE_BORRADO = 'borrar-todo';

/**
 * @returns {void}
 */
export function avisarBorrado() {
  if (typeof BroadcastChannel !== 'function') {
    return;
  }
  const canal = new BroadcastChannel(CANAL_DE_BORRADO);
  canal.postMessage(MENSAJE_DE_BORRADO);
  canal.close();
}

/**
 * @param {() => void} alBorrar
 * @returns {() => void}
 */
export function escucharBorrado(alBorrar) {
  if (typeof BroadcastChannel !== 'function') {
    return () => {};
  }
  const canal = new BroadcastChannel(CANAL_DE_BORRADO);
  canal.addEventListener('message', () => alBorrar());
  return () => canal.close();
}
