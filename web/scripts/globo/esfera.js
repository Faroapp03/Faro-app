export const GRADOS = Object.freeze({ mediaVuelta: 180, vuelta: 360, polo: 90 });
const RADIANES_POR_GRADO = Math.PI / GRADOS.mediaVuelta;
export const PASO_DE_GIRO_GRADOS = 15;
export const ZOOM = Object.freeze({ minimo: 1, maximo: 3, paso: 1.25 });
const RADIO_RELATIVO = 0.42;

/**
 * @typedef {{ longitud: number, latitud: number }} Coordenadas
 */
/**
 * @typedef {{ centro: Coordenadas, zoom: number }} Vista
 */
/**
 * @typedef {readonly [number, number, number, number, number, number, number, number, number]} Giro
 */

/** @param {number} valor @param {number} minimo @param {number} maximo @returns {number} */
function acotar(valor, minimo, maximo) {
  return Math.min(maximo, Math.max(minimo, valor));
}

/** @param {number} longitud @returns {number} */
function longitudNormal(longitud) {
  const vueltas = Math.ceil((longitud - GRADOS.mediaVuelta) / GRADOS.vuelta);
  return longitud - vueltas * GRADOS.vuelta;
}

/**
 * @param {number} longitud
 * @param {number} latitud
 * @returns {[number, number, number]}
 */
export function puntoDeLaEsfera(longitud, latitud) {
  const [lambda, phi] = [longitud * RADIANES_POR_GRADO, latitud * RADIANES_POR_GRADO];
  return [Math.cos(phi) * Math.sin(lambda), Math.sin(phi), Math.cos(phi) * Math.cos(lambda)];
}

/**
 * @param {Coordenadas} centro
 * @returns {Giro}
 */
export function giroHacia({ longitud, latitud }) {
  const [lambda, phi] = [-longitud * RADIANES_POR_GRADO, latitud * RADIANES_POR_GRADO];
  const [cosenoLambda, senoLambda] = [Math.cos(lambda), Math.sin(lambda)];
  const [cosenoPhi, senoPhi] = [Math.cos(phi), Math.sin(phi)];
  return [
    cosenoLambda,
    0,
    senoLambda,
    senoPhi * senoLambda,
    cosenoPhi,
    -senoPhi * cosenoLambda,
    -cosenoPhi * senoLambda,
    senoPhi,
    cosenoPhi * cosenoLambda,
  ];
}

/**
 * @param {Giro} giro
 * @returns {Float32Array}
 */
export function giroPorColumnas(giro) {
  return Float32Array.of(giro[0], giro[3], giro[6], giro[1], giro[4], giro[7], giro[2], giro[5], giro[8]);
}

/**
 * @param {Vista} vista
 * @param {number} longitud
 * @param {number} latitud
 * @returns {{ horizontal: number, vertical: number, visible: boolean }}
 */
export function proyectar(vista, longitud, latitud) {
  const giro = giroHacia(vista.centro);
  const [puntoX, puntoY, puntoZ] = puntoDeLaEsfera(longitud, latitud);
  return {
    horizontal: giro[0] * puntoX + giro[1] * puntoY + giro[2] * puntoZ,
    vertical: giro[3] * puntoX + giro[4] * puntoY + giro[5] * puntoZ,
    visible: giro[6] * puntoX + giro[7] * puntoY + giro[8] * puntoZ >= 0,
  };
}

/**
 * @param {Vista} vista
 * @param {number} horizontal
 * @param {number} vertical
 * @returns {Coordenadas | null}
 */
export function coordenadasEn(vista, horizontal, vertical) {
  const distancia = horizontal * horizontal + vertical * vertical;
  if (distancia > 1) {
    return null;
  }
  const profundidad = Math.sqrt(1 - distancia);
  const giro = giroHacia(vista.centro);
  const puntoX = giro[0] * horizontal + giro[3] * vertical + giro[6] * profundidad;
  const puntoY = giro[1] * horizontal + giro[4] * vertical + giro[7] * profundidad;
  const puntoZ = giro[2] * horizontal + giro[5] * vertical + giro[8] * profundidad;
  return {
    longitud: Math.atan2(puntoX, puntoZ) / RADIANES_POR_GRADO,
    latitud: Math.asin(acotar(puntoY, -1, 1)) / RADIANES_POR_GRADO,
  };
}

/**
 * @param {number} ancho
 * @param {number} alto
 * @param {number} zoom
 * @returns {number}
 */
export function radioEnPixeles(ancho, alto, zoom) {
  return Math.min(ancho, alto) * RADIO_RELATIVO * zoom;
}

/**
 * @param {Vista} vista
 * @param {number} longitud
 * @param {number} latitud
 * @returns {Vista}
 */
export function girar(vista, longitud, latitud) {
  return {
    centro: {
      longitud: longitudNormal(vista.centro.longitud + longitud),
      latitud: acotar(vista.centro.latitud + latitud, -GRADOS.polo, GRADOS.polo),
    },
    zoom: vista.zoom,
  };
}

/**
 * @param {Vista} vista
 * @param {number} dx
 * @param {number} dy
 * @param {number} radio
 * @returns {Vista}
 */
export function arrastrar(vista, dx, dy, radio) {
  return girar(vista, -dx / radio / RADIANES_POR_GRADO, dy / radio / RADIANES_POR_GRADO);
}

/**
 * @param {Vista} vista
 * @param {1 | -1} sentido
 * @returns {Vista}
 */
export function acercar(vista, sentido) {
  const zoom = acotar(vista.zoom * ZOOM.paso ** sentido, ZOOM.minimo, ZOOM.maximo);
  return { centro: vista.centro, zoom };
}

/**
 * @param {Vista} vista
 * @param {Coordenadas | null | undefined} centro
 * @returns {Vista}
 */
export function centrarEn(vista, centro) {
  return centro ? { centro: { longitud: centro.longitud, latitud: centro.latitud }, zoom: vista.zoom } : vista;
}
