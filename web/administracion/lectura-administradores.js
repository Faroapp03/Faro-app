/** @typedef {'sin-leer'|'leyendo'|'leida'|'fallida'} SituacionLectura */

/** @param {() => Promise<boolean>} leer @param {() => boolean} libre */
export function crearLecturaAdministradores(leer, libre) {
  /** @type {SituacionLectura} */
  let situacion = 'sin-leer';
  let esperando = false;
  async function leerAhora() {
    esperando = false;
    situacion = 'leyendo';
    let leida = false;
    try {
      leida = await leer();
    } finally {
      situacion = leida ? 'leida' : 'fallida';
    }
  }
  function pedir() {
    if (situacion === 'leyendo') {
      return Promise.resolve();
    }
    if (libre()) {
      return leerAhora();
    }
    esperando = true;
    return Promise.resolve();
  }
  return {
    pedir,
    alCambiarEstado() {
      if (esperando && situacion !== 'leyendo' && libre()) {
        void leerAhora();
      }
    },
    alEntrarEnApartado() {
      if (situacion === 'sin-leer' || situacion === 'fallida') {
        void pedir();
      }
    },
  };
}
