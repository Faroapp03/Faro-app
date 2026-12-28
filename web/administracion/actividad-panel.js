export const EVENTOS_ACTIVIDAD = Object.freeze(['pointerdown', 'keydown', 'wheel', 'touchstart', 'touchmove']);

/** @param {EventTarget} objetivo @param {(evento: Event) => void} alActividad */
export function escucharActividad(objetivo, alActividad) {
  for (const tipo of EVENTOS_ACTIVIDAD) {
    objetivo.addEventListener(tipo, alActividad, { passive: true });
  }
}
