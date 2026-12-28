import { COPIA, HUELLAS } from './catalogo.js';
import { guardarCopia } from './copia.js';
import { PAQUETE } from './generado.js';
import { ESTADO_DEL_PAQUETE, LATIDO_MS, PROGRESO_DEL_PAQUETE, responderPaquete } from './paquete.js';

/** @type {Promise<void> | null} */
let recuperandoControl = null;

function recuperarElControl() {
  recuperandoControl ??= (async () => {
    const imprescindible = HUELLAS.keys().next().value;
    if (imprescindible && !(await caches.match(imprescindible, { cacheName: COPIA }))) {
      await guardarCopia();
    }
    await self.clients.claim();
  })().finally(() => {
    recuperandoControl = null;
  });
  return recuperandoControl;
}

/** @param {ExtendableMessageEvent['source']} cliente @param {boolean} revisar */
export async function recuperarYResponderPaquete(cliente, revisar) {
  const avisos = setInterval(() => cliente?.postMessage({ type: PROGRESO_DEL_PAQUETE, version: PAQUETE }), LATIDO_MS);
  try {
    await recuperarElControl();
  } catch {
    cliente?.postMessage({ type: ESTADO_DEL_PAQUETE, version: PAQUETE, completo: false });
    return;
  } finally {
    clearInterval(avisos);
  }
  await responderPaquete(cliente, revisar);
}
