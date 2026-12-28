import './comprobado.js';
import { prepararPaquete } from './paquete.js';

/**
 * @typedef {{ connection?: { saveData?: boolean, type?: string } }} NavegadorConRed
 */

const ACTUALIZACION_PERIODICA = 'faro-actualizar';
const PRECARGAR_PAQUETE = 'PRECARGAR_PAQUETE';
const INSTALACION_TERMINADA = new Set(['installed', 'activating', 'activated', 'redundant']);

function ahorraDatos() {
  const conexion = /** @type {NavegadorConRed} */ (self.navigator)?.connection;
  return conexion?.saveData === true || conexion?.type === 'cellular';
}

/**
 * @param {ServiceWorker} trabajador
 * @returns {Promise<void>}
 */
function finDeLaInstalacion(trabajador) {
  return new Promise(
    /** @param {() => void} resolver */ (resolver) => {
      const mirar = () => {
        if (!INSTALACION_TERMINADA.has(trabajador.state)) {
          return;
        }
        trabajador.removeEventListener('statechange', mirar);
        resolver();
      };
      trabajador.addEventListener('statechange', mirar);
      mirar();
    },
  );
}

async function actualizarEnSegundoPlano() {
  if (ahorraDatos()) {
    return;
  }
  try {
    await self.registration.update();
  } catch (error) {
    console.warn('Faro: no se ha podido buscar una versión nueva en segundo plano.', error);
    return;
  }
  const instalando = self.registration.installing;
  if (instalando) {
    await finDeLaInstalacion(instalando);
  }
  const enEspera = self.registration.waiting;
  if (enEspera) {
    enEspera.postMessage({ type: PRECARGAR_PAQUETE });
  } else {
    await prepararPaquete();
  }
}

export { ACTUALIZACION_PERIODICA, actualizarEnSegundoPlano, PRECARGAR_PAQUETE };
