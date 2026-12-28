import { codigoDelFragmento } from './formato.js';

/**
 * @returns {string | null}
 */
export function tomarCodigoDelFragmento() {
  const tomar =
    typeof window === 'undefined' ? undefined : Reflect.get(window, Symbol.for('faro.fragmento.transitorio'));
  const fragmento = typeof tomar === 'function' ? tomar() : location.hash;
  const codigo = codigoDelFragmento(fragmento ?? '');
  if (codigo === null) {
    return null;
  }
  if (typeof tomar !== 'function') {
    history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  }
  return codigo;
}

export const codigoRecibido = tomarCodigoDelFragmento();
