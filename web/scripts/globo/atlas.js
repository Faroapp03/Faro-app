export const CELDA = 64;
export const COLUMNAS = 8;
const PROPORCION_DE_UNA_BANDERA = 1.5;

/**
 * @typedef {{ lienzo: HTMLCanvasElement, casillas: Map<string, number>, columnas: number, filas: number }} Atlas
 */

/** @param {number} valor */
export function potenciaDeDos(valor) {
  let potencia = 1;
  while (potencia < valor) {
    potencia *= 2;
  }
  return potencia;
}

/**
 * @param {number} cuantas
 * @returns {number}
 */
export function filasDelAtlas(cuantas) {
  return potenciaDeDos(Math.max(1, Math.ceil(cuantas / COLUMNAS)) * CELDA) / CELDA;
}

/** @param {CanvasImageSource} imagen */
function proporcionDe(imagen) {
  const { naturalWidth: ancho = 0, naturalHeight: alto = 0 } = /** @type {Partial<HTMLImageElement>} */ (imagen);
  return ancho > 0 && alto > 0 ? ancho / alto : PROPORCION_DE_UNA_BANDERA;
}

/**
 * @param {CanvasRenderingContext2D} dibujo
 * @param {CanvasImageSource} imagen
 * @param {number} casilla
 * @returns {boolean}
 */
function dibujarBandera(dibujo, imagen, casilla) {
  const [x, y] = [(casilla % COLUMNAS) * CELDA, Math.floor(casilla / COLUMNAS) * CELDA];
  const ancho = CELDA * Math.max(1, proporcionDe(imagen));
  dibujo.save();
  try {
    dibujo.beginPath();
    dibujo.rect(x, y, CELDA, CELDA);
    dibujo.clip();
    dibujo.drawImage(imagen, x + (CELDA - ancho) / 2, y, ancho, CELDA);
    return true;
  } catch {
    dibujo.clearRect(x, y, CELDA, CELDA);
    return false;
  } finally {
    dibujo.restore();
  }
}

/**
 * @param {ReadonlyMap<string, CanvasImageSource>} imagenes
 * @param {() => HTMLCanvasElement} [crearLienzo]
 * @returns {Atlas | null}
 */
export function dibujarAtlas(imagenes, crearLienzo = () => document.createElement('canvas')) {
  if (imagenes.size === 0) {
    return null;
  }
  const filas = filasDelAtlas(imagenes.size);
  const lienzo = crearLienzo();
  [lienzo.width, lienzo.height] = [COLUMNAS * CELDA, filas * CELDA];
  const dibujo = lienzo.getContext('2d');
  if (!dibujo) {
    return null;
  }
  /** @type {Map<string, number>} */
  const casillas = new Map();
  for (const [codigo, imagen] of imagenes) {
    if (dibujarBandera(dibujo, imagen, casillas.size)) {
      casillas.set(codigo, casillas.size);
    }
  }
  return casillas.size > 0 ? { lienzo, casillas, columnas: COLUMNAS, filas } : null;
}
