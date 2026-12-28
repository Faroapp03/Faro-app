const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const CARACTERES_POR_GRUPO = 4;

export const TIPOS = Object.freeze({
  aiBom: 'application/vnd.cyclonedx+json',
  certificado: 'application/vnd.faro.clave-diaria+json',
  instalacion: 'application/vnd.faro.instalacion+json',
  manifiesto: 'application/vnd.faro.manifiesto-del-dispositivo+json',
  respuestaMcp: 'application/vnd.faro.respuesta-mcp+json',
} as const);

const CODIFICADOR = new TextEncoder();

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function aBase64(bytes: Uint8Array): string {
  let binario = '';
  for (const byte of bytes) {
    binario += String.fromCharCode(byte);
  }
  return btoa(binario);
}

/**
 * @param {unknown} codificado
 * @returns {Uint8Array<ArrayBuffer> | null}
 */
export function bytesDeBase64(codificado: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof codificado !== 'string' || !BASE64.test(codificado) || codificado.length % CARACTERES_POR_GRUPO !== 0) {
    return null;
  }
  return Uint8Array.from(atob(codificado), (letra) => letra.charCodeAt(0));
}

/**
 * @param {string} tipo
 * @param {Uint8Array} contenido
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function mensajeAFirmar(tipo: string, contenido: Uint8Array): Uint8Array<ArrayBuffer> {
  const longitudDelTipo = CODIFICADOR.encode(tipo).length;
  const cabecera = CODIFICADOR.encode(`DSSEv1 ${longitudDelTipo} ${tipo} ${contenido.length} `);
  const mensaje = new Uint8Array(cabecera.length + contenido.length);
  mensaje.set(cabecera);
  mensaje.set(contenido, cabecera.length);
  return mensaje;
}
