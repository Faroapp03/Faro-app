/**
 * @param {number} milisegundos
 * @returns {AbortSignal}
 */
function senalConTiempo(milisegundos) {
  const control = new AbortController();
  setTimeout(() => control.abort(new DOMException('La petición ha tardado demasiado.', 'TimeoutError')), milisegundos);
  return control.signal;
}

/**
 * @param {AbortSignal[]} senales
 * @returns {AbortSignal}
 */
function senalDeCualquiera(senales) {
  const control = new AbortController();
  const cortada = senales.find((senal) => senal.aborted);
  if (cortada) {
    control.abort(cortada.reason);
    return control.signal;
  }
  for (const senal of senales) {
    senal.addEventListener('abort', () => control.abort(senal.reason), { once: true, signal: control.signal });
  }
  return control.signal;
}

/**
 * @param {typeof AbortSignal} [clase]
 * @returns {void}
 */
export function completarAbortSignal(clase = globalThis.AbortSignal) {
  if (typeof clase.timeout !== 'function') {
    clase.timeout = senalConTiempo;
  }
  if (typeof clase.any !== 'function') {
    clase.any = senalDeCualquiera;
  }
}

if (globalThis.AbortSignal) {
  completarAbortSignal();
}
