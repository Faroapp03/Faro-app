const MARCA = '#codigo=';

/** @returns {string | null} */
function recoger() {
  if (!location.hash.startsWith(MARCA)) {
    return null;
  }
  const valor = location.hash.slice(MARCA.length);
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  try {
    return decodeURIComponent(valor);
  } catch {
    return null;
  }
}

let codigo = recoger();

/**
 * @returns {string | null}
 */
export function tomarCodigo() {
  const valor = codigo;
  codigo = null;
  return valor;
}
