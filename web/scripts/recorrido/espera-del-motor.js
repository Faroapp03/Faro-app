import { CopiaDelPaqueteIncompleta } from '../motor-local/cliente.js';
import { PaqueteSinRespuesta } from '../paquete-sin-conexion.js';
import { traducible } from '../textos.js';
import { ERROR_SIN_DATOS, ErrorFaro, errorDeCancelacion } from './api/errores.js';
import { MotorNoListo, pedir } from './motor.js';
import { vigilarElAvanceDeLaCopia } from './preparacion.js';

/** @import { Operacion } from './motor.js' */

const MAX_INTENTOS = 60;
const MS_ENTRE_INTENTOS = 3000;
const LIMITE_TOTAL_MS = 900_000;
const LIMITE_DE_LA_COPIA_MS = 1_800_000;
const SIN_DATOS = traducible(ERROR_SIN_DATOS);

/**
 * @param {number} ms
 * @param {AbortSignal} senal
 * @returns {Promise<void>}
 */
function esperarMs(ms, senal) {
  return new Promise((listo) => {
    const alCancelar = () => {
      clearTimeout(plazo);
      listo();
    };
    const plazo = setTimeout(() => {
      senal.removeEventListener('abort', alCancelar);
      listo();
    }, ms);
    senal.addEventListener('abort', alCancelar, { once: true });
  });
}

/**
 * @param {number} ms
 * @param {AbortController} limite
 * @returns {{ contar: () => void, parar: () => void }}
 */
function presupuesto(ms, limite) {
  let restante = ms;
  /** @type {number | null} */
  let desde = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let plazo;
  return {
    contar() {
      if (desde === null) {
        desde = Date.now();
        plazo = setTimeout(() => limite.abort(new ErrorFaro(SIN_DATOS, 0, {})), restante);
      }
    },
    parar() {
      if (desde !== null) {
        clearTimeout(plazo);
        restante -= Date.now() - desde;
        desde = null;
      }
    },
  };
}

/** @param {unknown} error @param {number} intento */
function comprobarSiPuedeReintentar(error, intento) {
  if (!(error instanceof MotorNoListo)) {
    throw error;
  }
  if (
    error.cause instanceof PaqueteSinRespuesta ||
    error.cause instanceof CopiaDelPaqueteIncompleta ||
    intento >= MAX_INTENTOS
  ) {
    throw new ErrorFaro(SIN_DATOS, 0, {});
  }
}

/**
 * @param {Operacion} operacion
 * @param {Record<string, unknown>} cuerpo
 * @param {{ alEsperarLaCopia?: () => void, alTenerLaCopia?: () => void, alReintentar?: () => void,
 *   esperar?: (ms: number, senal: AbortSignal) => Promise<unknown>,
 *   senal?: AbortSignal }} [opciones]
 * @returns {Promise<{ respuesta: Record<string, unknown>, intentos: number }>}
 */
export async function pedirMientrasSePrepara(
  operacion,
  cuerpo,
  { alEsperarLaCopia = () => {}, alTenerLaCopia = () => {}, alReintentar = () => {}, esperar = esperarMs, senal } = {},
) {
  const limite = new AbortController();
  const delMotor = presupuesto(LIMITE_TOTAL_MS, limite);
  const deLaCopia = presupuesto(LIMITE_DE_LA_COPIA_MS, limite);
  /** @type {(() => void) | undefined} */
  let dejarDeVigilar;
  const contarTiempoDelMotor = () => {
    dejarDeVigilar?.();
    dejarDeVigilar = undefined;
    deLaCopia.parar();
    delMotor.contar();
  };
  const avisos = {
    alEsperarLaCopia: () => {
      delMotor.parar();
      deLaCopia.contar();
      dejarDeVigilar?.();
      dejarDeVigilar = vigilarElAvanceDeLaCopia(() => limite.abort(new ErrorFaro(SIN_DATOS, 0, {})));
      alEsperarLaCopia();
    },
    alTenerLaCopia: () => {
      contarTiempoDelMotor();
      alTenerLaCopia();
    },
  };
  const alCancelar = () => limite.abort(errorDeCancelacion());
  if (senal?.aborted) {
    alCancelar();
  }
  senal?.addEventListener('abort', alCancelar, { once: true });
  try {
    for (let intento = 1; ; intento += 1) {
      try {
        return { respuesta: await pedir(operacion, cuerpo, limite.signal, avisos), intentos: intento };
      } catch (error) {
        comprobarSiPuedeReintentar(error, intento);
        contarTiempoDelMotor();
        alReintentar();
        await esperar(MS_ENTRE_INTENTOS, limite.signal);
        limite.signal.throwIfAborted();
      }
    }
  } finally {
    dejarDeVigilar?.();
    delMotor.parar();
    deLaCopia.parar();
    senal?.removeEventListener('abort', alCancelar);
  }
}
