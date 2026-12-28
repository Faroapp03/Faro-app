const MAX_RESPUESTAS_GUARDADAS = 64;

/**
 * @type {Map<string, Promise<unknown>>}
 */
const memoria = new Map();

/**
 * @param {string} clave
 * @param {Promise<unknown>} promesa
 * @returns {void}
 */
function guardar(clave, promesa) {
  memoria.set(clave, promesa);
  if (memoria.size > MAX_RESPUESTAS_GUARDADAS) {
    const masAntigua = memoria.keys().next();
    if (!masAntigua.done) {
      memoria.delete(masAntigua.value);
    }
  }
}

/**
 * @template Respuesta
 * @param {string} clave
 * @param {() => Promise<Respuesta>} pedirla
 * @returns {Promise<Respuesta>}
 */
export function unaVez(clave, pedirla) {
  const guardada = memoria.get(clave);
  if (guardada) {
    return /** @type {Promise<Respuesta>} */ (guardada);
  }
  const olvidar = () => {
    if (memoria.get(clave) === promesa) {
      memoria.delete(clave);
    }
  };
  const promesa = pedirla().catch((error) => {
    olvidar();
    throw error;
  });
  guardar(clave, promesa);
  return promesa;
}

/**
 * @returns {void}
 */
export function olvidarLlamadas() {
  memoria.clear();
}
