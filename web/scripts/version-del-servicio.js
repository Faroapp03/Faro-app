export const LINEA_DE_LA_VERSION = /^(?:var|let|const) VERSION = (?:"([a-f0-9]{16})"|'([a-f0-9]{16})');$/gmu;

/**
 * @param {string} texto
 * @returns {string | null}
 */
export function versionDelServicio(texto) {
  const lineas = [...texto.matchAll(LINEA_DE_LA_VERSION)];
  const [linea] = lineas;
  return lineas.length === 1 && linea ? (linea[1] ?? linea[2] ?? null) : null;
}
