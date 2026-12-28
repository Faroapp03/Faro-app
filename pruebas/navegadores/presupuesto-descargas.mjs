export const PRESUPUESTO_DESCARGAS = Object.freeze({
  portada: Object.freeze({ direcciones: 0, peticiones: 0 }),
  acceso: Object.freeze({ direcciones: 0, peticiones: 0 }),
  inicio: Object.freeze({ direcciones: 70, peticiones: 82 }),
  'recorrido real': Object.freeze({ direcciones: 70, peticiones: 99 }),
  informe: Object.freeze({ direcciones: 70, peticiones: 82 }),
});

/**
 * @param {string} escenario
 * @returns {{ direcciones: number, peticiones: number }}
 */
export function presupuestoDe(escenario) {
  if (!Object.hasOwn(PRESUPUESTO_DESCARGAS, escenario)) {
    throw new Error(`El escenario «${escenario}» no tiene presupuesto de descargas (presupuesto-descargas.mjs)`);
  }
  return PRESUPUESTO_DESCARGAS[escenario];
}

/**
 * @param {string} escenario
 * @param {{ direcciones: number, peticiones: number }} medida
 * @returns {{ dentro: boolean, motivo: string }}
 */
export function comprobarPresupuesto(escenario, { direcciones, peticiones }) {
  const presupuesto = presupuestoDe(escenario);
  const dentro = direcciones <= presupuesto.direcciones && peticiones <= presupuesto.peticiones;
  const motivo =
    `${direcciones} direcciones y ${peticiones} peticiones (presupuesto: hasta ${presupuesto.direcciones} ` +
    `direcciones y ${presupuesto.peticiones} peticiones)`;
  return { dentro, motivo };
}
