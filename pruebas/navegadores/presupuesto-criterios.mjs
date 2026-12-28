const DESTINOS_JS = new Set(['script', 'worker', 'sharedworker', 'serviceworker']);

/**
 * @param {{ ruta: string, destino?: string | null | undefined }} peticion
 * @returns {boolean}
 */
const esJavaScriptDelServidor = ({ ruta, destino }) => DESTINOS_JS.has(destino ?? '') || /\.m?js$/u.test(ruta);

/**
 * @param {{ ruta: string, tipo: string }} vista
 * @returns {boolean}
 */
const esJavaScriptDelContexto = ({ ruta, tipo }) => tipo === 'script' || /\.m?js$/u.test(ruta);

export { esJavaScriptDelContexto, esJavaScriptDelServidor };
