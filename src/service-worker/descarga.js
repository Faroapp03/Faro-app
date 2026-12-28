const DESCARGA_PARADA_MS = 20_000;

/**
 * @template T
 * @param {string} archivo
 * @param {(senal: AbortSignal, recibido: () => void) => Promise<T>} descargar
 * @param {() => void} [alRecibir]
 * @returns {Promise<T>}
 */
async function sinPararse(archivo, descargar, alRecibir) {
  const corte = new AbortController();
  const cortar = () => corte.abort(new DOMException(`${archivo}: sin recibir datos`, 'TimeoutError'));
  let vigilancia = setTimeout(cortar, DESCARGA_PARADA_MS);
  const recibido = () => {
    clearTimeout(vigilancia);
    vigilancia = setTimeout(cortar, DESCARGA_PARADA_MS);
    alRecibir?.();
  };
  try {
    return await descargar(corte.signal, recibido);
  } finally {
    clearTimeout(vigilancia);
  }
}

/**
 * @param {Response} respuesta
 * @param {(acumulados: number) => void} [alRecibir]
 * @returns {Promise<ArrayBuffer>}
 */
async function bytesDe(respuesta, alRecibir) {
  if (!respuesta.body) {
    return respuesta.arrayBuffer();
  }
  const lector = respuesta.body.getReader();
  /** @type {Uint8Array[]} */
  const trozos = [];
  let largo = 0;
  for (let leido = await lector.read(); !leido.done; leido = await lector.read()) {
    trozos.push(leido.value);
    largo += leido.value.byteLength;
    alRecibir?.(largo);
  }
  const bytes = new Uint8Array(largo);
  let desde = 0;
  for (const trozo of trozos) {
    bytes.set(trozo, desde);
    desde += trozo.byteLength;
  }
  return bytes.buffer;
}

export { bytesDe, DESCARGA_PARADA_MS, sinPararse };
