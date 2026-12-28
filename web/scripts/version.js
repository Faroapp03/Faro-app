function controlActual() {
  return globalThis.navigator?.serviceWorker?.controller ?? null;
}

const controlAlAbrir = controlActual();

/**
 * @returns {boolean}
 */
export function versionCambiada() {
  if (controlAlAbrir === null) {
    return false;
  }
  return controlActual() !== controlAlAbrir;
}
