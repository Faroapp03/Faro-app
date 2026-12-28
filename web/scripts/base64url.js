// Generado desde src/comun/base64url.js; no editar esta copia.
const BASE64URL = /^[A-Za-z0-9_-]*$/;
const CARACTERES_POR_GRUPO = 4;

/**
 * @param {ArrayBuffer | Uint8Array} bytes
 * @returns {string}
 */
export function aBase64Url(bytes) {
  let binario = '';
  for (const byte of new Uint8Array(bytes)) {
    binario += String.fromCharCode(byte);
  }
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * @param {string} texto
 * @returns {Uint8Array<ArrayBuffer> | null}
 */
export function deBase64Url(texto) {
  if (!BASE64URL.test(texto)) {
    return null;
  }
  const base64 = texto.replace(/-/g, '+').replace(/_/g, '/');
  const grupos = Math.ceil(base64.length / CARACTERES_POR_GRUPO);
  try {
    return Uint8Array.from(atob(base64.padEnd(grupos * CARACTERES_POR_GRUPO, '=')), (letra) => letra.charCodeAt(0));
  } catch {
    return null;
  }
}
