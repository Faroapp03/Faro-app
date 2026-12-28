import './segundo-plano.js';
import { BASE, urlDe } from './catalogo.js';
import { SIN_GUARDAR } from './comprobado.js';
import { guardarCopia, HuellaQueNoCoincide } from './copia.js';
import { VERSION } from './generado.js';

const COPIA_DEL_ESTADO = `faro-estado:${BASE.href}`;
const ESTADO_DE_LA_INSTALACION = urlDe('service-worker/instalacion.json');
const INSTALACION_QUE_NO_COINCIDE = 'INSTALACION_QUE_NO_COINCIDE';

/**
 * @param {string} archivo
 */
async function dejarConstancia(archivo) {
  console.warn(`Faro: la copia sin conexión no se puede guardar: ${archivo} no es el de esta versión.`);
  await avisarQueNoCoincide(archivo);
  try {
    const estado = await caches.open(COPIA_DEL_ESTADO);
    const constancia = JSON.stringify({ motivo: 'no-coincide', archivo, version: VERSION, cuando: Date.now() });
    await estado.put(
      ESTADO_DE_LA_INSTALACION,
      new Response(constancia, { headers: { 'content-type': 'application/json; charset=utf-8', ...SIN_GUARDAR } }),
    );
  } catch {}
}

/**
 * @param {string} archivo
 */
async function avisarQueNoCoincide(archivo) {
  try {
    const ventanas = (await self.clients.matchAll?.({ type: 'window', includeUncontrolled: true })) ?? [];
    for (const ventana of ventanas) {
      ventana.postMessage({ type: INSTALACION_QUE_NO_COINCIDE, archivo, base: BASE.href });
    }
  } catch {}
}

async function instalarVersion() {
  await caches.delete(COPIA_DEL_ESTADO);
  try {
    await guardarCopia();
  } catch (error) {
    if (error instanceof HuellaQueNoCoincide) {
      await dejarConstancia(error.archivo);
    }
    throw error;
  }
}

export { COPIA_DEL_ESTADO, dejarConstancia, instalarVersion };
