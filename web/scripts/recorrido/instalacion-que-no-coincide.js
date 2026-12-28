import { traducible } from '../textos.js';
import { ERROR_INSTALACION_QUE_NO_COINCIDE, ErrorFaro } from './api/errores.js';

const MARCA_NO_COINCIDE = 'instalacionNoCoincide';
const EVENTO_NO_COINCIDE = 'faro-instalacion-no-coincide';

/** @returns {boolean} */
export function laInstalacionNoCoincide() {
  return globalThis.document?.documentElement?.dataset[MARCA_NO_COINCIDE] !== undefined;
}

/**
 * @template T
 * @param {Promise<T>} promesa
 * @returns {Promise<T>}
 */
export async function antesDeQueNoCoincida(promesa) {
  /** @type {() => void} */
  let dejar = () => {};
  /** @type {Promise<never>} */
  const senal = new Promise((_, rechazar) => {
    const fallar = () => rechazar(new ErrorFaro(traducible(ERROR_INSTALACION_QUE_NO_COINCIDE), 0, {}));
    if (laInstalacionNoCoincide()) {
      fallar();
      return;
    }
    globalThis.addEventListener?.(EVENTO_NO_COINCIDE, fallar, { once: true });
    dejar = () => globalThis.removeEventListener?.(EVENTO_NO_COINCIDE, fallar);
  });
  try {
    return await Promise.race([promesa, senal]);
  } finally {
    dejar();
  }
}
