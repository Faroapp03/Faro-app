import { GRADOS } from './esfera.js';
import { ALTO_PX, AUMENTO_DEL_ELEGIDO, BANDERA, enOrdenDeDibujo, FORMA_DE_LA_MARCA, MARCA } from './luces.js';
import { SinWebgl } from './webgl.js';

const TINTE_DEL_ELEGIDO = 0.5;
const OPACIDAD_DE_LAS_FRONTERAS = 0.55;
const GROSOR_DE_LAS_FRONTERAS = 0.75;
const BYTES_DE_UN_PIXEL = 4;
const MAXIMO_DEL_CANAL = 255;
const COPIAS = [-1, 0, 1];

/**
 * @param {number} ancho
 * @param {number} alto
 * @param {number} zoom
 * @returns {number}
 */
export function radioPlano(ancho, alto, zoom) {
  return zoom * Math.max(ancho / (2 * Math.PI), alto / Math.PI);
}

/**
 * @param {import('./esfera.js').Vista} vista
 * @param {number} ancho
 * @param {number} alto
 * @returns {import('./esfera.js').Vista}
 */
export function vistaPlana(vista, ancho, alto) {
  const mitad = (alto / 2 / radioPlano(ancho, alto, vista.zoom)) * (GRADOS.mediaVuelta / Math.PI);
  const limite = Math.max(0, GRADOS.polo - mitad);
  const latitud = Math.min(limite, Math.max(-limite, vista.centro.latitud));
  return { centro: { longitud: vista.centro.longitud, latitud }, zoom: vista.zoom };
}

/** @param {number} grados */
function diferenciaDeLongitud(grados) {
  return grados - Math.ceil((grados - GRADOS.mediaVuelta) / GRADOS.vuelta) * GRADOS.vuelta;
}

/**
 * @param {number} ancho
 * @param {number} alto
 */
export function proyeccionPlana(ancho, alto) {
  const enRadianes = Math.PI / GRADOS.mediaVuelta;
  return {
    /** @param {import('./esfera.js').Vista} vista @param {number} longitud @param {number} latitud */
    proyectar(vista, longitud, latitud) {
      const { centro } = vistaPlana(vista, ancho, alto);
      const horizontal = diferenciaDeLongitud(longitud - centro.longitud) * enRadianes;
      return { horizontal, vertical: (latitud - centro.latitud) * enRadianes, visible: true };
    },
    /**
     * @param {import('./esfera.js').Vista} vista
     * @param {number} horizontal
     * @param {number} vertical
     * @returns {import('./esfera.js').Coordenadas | null}
     */
    coordenadasEn(vista, horizontal, vertical) {
      const { centro } = vistaPlana(vista, ancho, alto);
      const latitud = centro.latitud + vertical / enRadianes;
      if (Math.abs(latitud) > GRADOS.polo) {
        return null;
      }
      return { longitud: diferenciaDeLongitud(centro.longitud + horizontal / enRadianes), latitud };
    },
  };
}

/**
 * @param {{ mapa: Uint8Array, ancho: number, alto: number }} geometria
 * @param {number[]} elegidos
 * @param {number[]} color
 */
function tinteDe({ mapa, ancho, alto }, elegidos, color) {
  const lienzo = document.createElement('canvas');
  [lienzo.width, lienzo.height] = [ancho, alto];
  const dibujo = lienzo.getContext('2d');
  if (!dibujo || elegidos.length === 0) {
    return null;
  }
  const imagen = dibujo.createImageData(ancho, alto);
  const [rojo = 1, verde = 1, azul = 0] = color.map((canal) => Math.round(canal * MAXIMO_DEL_CANAL));
  const buscados = new Set(elegidos);
  for (let i = 0; i < mapa.length; i += 1) {
    if (buscados.has(mapa[i] ?? 0)) {
      imagen.data.set([rojo, verde, azul, Math.round(TINTE_DEL_ELEGIDO * MAXIMO_DEL_CANAL)], i * BYTES_DE_UN_PIXEL);
    }
  }
  dibujo.putImageData(imagen, 0, 0);
  return lienzo;
}

/** @param {number[]} color @param {number} [alfa] */
function css([rojo = 0, verde = 0, azul = 0], alfa = 1) {
  const canal = (/** @type {number} */ valor) => Math.round(valor * MAXIMO_DEL_CANAL);
  return `rgb(${canal(rojo)} ${canal(verde)} ${canal(azul)} / ${alfa})`;
}

/**
 * @param {CanvasRenderingContext2D} dibujo
 * @param {Plano} plano
 * @param {Marco} marco
 */
function pintarTierra(dibujo, plano, { x, y, radio }) {
  const [anchoDelMundo, altoDelMundo] = [2 * Math.PI * radio, Math.PI * radio];
  dibujo.fillStyle = css(plano.colores.mar);
  for (const copia of COPIAS) {
    const izquierda = x + copia * anchoDelMundo;
    dibujo.fillRect(izquierda, y, anchoDelMundo, altoDelMundo);
    if (plano.tierra) {
      dibujo.drawImage(plano.tierra, izquierda, y, anchoDelMundo, altoDelMundo);
    }
    if (plano.tinte?.lienzo) {
      dibujo.drawImage(plano.tinte.lienzo, izquierda, y, anchoDelMundo, altoDelMundo);
    }
  }
}

/**
 * @param {CanvasRenderingContext2D} dibujo
 * @param {Plano} plano
 * @param {Marco} marco
 */
function pintarFronteras(dibujo, plano, { x, y, radio, densidad }) {
  const enPixeles = (radio * Math.PI) / GRADOS.mediaVuelta;
  dibujo.beginPath();
  for (const copia of COPIAS) {
    const origen = x + copia * 2 * Math.PI * radio + GRADOS.mediaVuelta * enPixeles;
    for (const anillo of plano.anillos) {
      for (let i = 0; i < anillo.length; i += 2) {
        const [longitud = 0, latitud = 0] = [anillo[i], anillo[i + 1]];
        const salta = i === 0 || Math.abs(longitud - (anillo[i - 2] ?? 0)) > GRADOS.mediaVuelta;
        const [px, py] = [origen + longitud * enPixeles, y + (GRADOS.polo - latitud) * enPixeles];
        salta ? dibujo.moveTo(px, py) : dibujo.lineTo(px, py);
      }
    }
  }
  Object.assign(dibujo, {
    strokeStyle: css(plano.colores.frontera, OPACIDAD_DE_LAS_FRONTERAS),
    lineWidth: GROSOR_DE_LAS_FRONTERAS * densidad,
    lineJoin: 'round',
  });
  dibujo.stroke();
}

/**
 * @param {CanvasRenderingContext2D} dibujo
 * @param {Plano} plano
 * @param {{ codigo: string, px: number, py: number, elegida: boolean, densidad: number }} marca
 */
function pintarChincheta(dibujo, plano, { codigo, px, py, elegida, densidad }) {
  const forma = FORMA_DE_LA_MARCA;
  const lado = ALTO_PX * densidad * (elegida ? 1 + AUMENTO_DEL_ELEGIDO : 1);
  const [relleno, filete] = elegida
    ? [plano.colores.resalte, plano.colores.resalteFilete]
    : [plano.colores.marca, plano.colores.marcaFilete];
  dibujo.save();
  dibujo.translate(px - lado / 2, py - (forma.punta / forma.lado) * lado);
  dibujo.scale(lado / forma.lado, lado / forma.lado);
  const chincheta = new Path2D(MARCA);
  Object.assign(dibujo, {
    fillStyle: css(relleno),
    strokeStyle: css(filete),
    lineWidth: forma.filete,
    lineJoin: 'round',
  });
  dibujo.fill(chincheta);
  dibujo.stroke(chincheta);
  const bandera = plano.banderas.get(codigo);
  const circulo = new Path2D();
  circulo.arc(BANDERA.horizontal, BANDERA.vertical, bandera ? BANDERA.radio : forma.radioDeLaLuz, 0, 2 * Math.PI);
  if (bandera) {
    pintarBandera(dibujo, bandera, circulo);
    dibujo.lineWidth = Math.max(forma.aro, forma.lado / lado);
    dibujo.stroke(circulo);
  } else {
    dibujo.fillStyle = css(filete);
    dibujo.fill(circulo);
  }
  dibujo.restore();
}

/**
 * @param {CanvasRenderingContext2D} dibujo
 * @param {HTMLImageElement} bandera
 * @param {Path2D} circulo
 */
function pintarBandera(dibujo, bandera, circulo) {
  const alto = (2 * BANDERA.radio) / FORMA_DE_LA_MARCA.ajuste;
  const proporcion =
    bandera.naturalWidth > 0 && bandera.naturalHeight > 0 ? bandera.naturalWidth / bandera.naturalHeight : 1;
  const ancho = alto * Math.max(1, proporcion);
  dibujo.save();
  dibujo.clip(circulo);
  try {
    dibujo.drawImage(bandera, BANDERA.horizontal - ancho / 2, BANDERA.vertical - alto / 2, ancho, alto);
  } catch {
  } finally {
    dibujo.restore();
  }
}

/**
 * @typedef {Object} Plano
 * @property {HTMLCanvasElement} lienzo
 * @property {CanvasRenderingContext2D} dibujo
 * @property {import('./pintor.js').Colores} colores
 * @property {import('./pintor.js').Geometria} geometria
 * @property {Float64Array[]} anillos
 * @property {CanvasImageSource | null} tierra
 * @property {{ clave: string, lienzo: HTMLCanvasElement | null } | null} tinte
 * @property {import('./luces.js').Luz[]} luces
 * @property {string | null} elegido
 * @property {ReadonlyMap<string, HTMLImageElement>} banderas
 */
/**
 * @typedef {{ x: number, y: number, radio: number, densidad: number }} Marco
 */

/**
 * @param {Plano} plano
 * @param {import('./esfera.js').Vista} vista
 * @param {number[]} elegidos
 */
function pintarPlano(plano, vista, elegidos) {
  const { lienzo, dibujo, colores } = plano;
  const densidad = lienzo.width / Math.max(1, lienzo.clientWidth);
  const [anchoCss, altoCss] = [lienzo.width / densidad, lienzo.height / densidad];
  const { centro, zoom } = vistaPlana(vista, anchoCss, altoCss);
  const radio = radioPlano(anchoCss, altoCss, zoom) * densidad;
  const enPixeles = (radio * Math.PI) / GRADOS.mediaVuelta;
  const marco = {
    x: lienzo.width / 2 - (centro.longitud + GRADOS.mediaVuelta) * enPixeles,
    y: lienzo.height / 2 - (GRADOS.polo - centro.latitud) * enPixeles,
    radio,
    densidad,
  };
  const clave = elegidos.join(',');
  if (plano.tinte?.clave !== clave) {
    plano.tinte = { clave, lienzo: tinteDe(plano.geometria, elegidos, colores.resalte) };
  }
  dibujo.setTransform(1, 0, 0, 1, 0, 0);
  dibujo.fillStyle = css(colores.espacio);
  dibujo.fillRect(0, 0, lienzo.width, lienzo.height);
  pintarTierra(dibujo, plano, marco);
  pintarFronteras(dibujo, plano, marco);
  for (const luz of enOrdenDeDibujo(plano.luces, plano.elegido)) {
    const px = lienzo.width / 2 + diferenciaDeLongitud(luz.longitud - centro.longitud) * enPixeles;
    const py = lienzo.height / 2 - (luz.latitud - centro.latitud) * enPixeles;
    pintarChincheta(dibujo, plano, { codigo: luz.codigo, px, py, elegida: luz.codigo === plano.elegido, densidad });
  }
}

/**
 * @param {HTMLCanvasElement} lienzo
 * @param {import('./pintor.js').Geometria} geometria
 * @param {import('./pintor.js').Colores} colores
 * @param {import('./fronteras.js').Fronteras} fronteras
 * @returns {import('./pintor.js').Pintor}
 */
export function crearPintorPlano(lienzo, geometria, colores, fronteras) {
  const dibujo = lienzo.getContext('2d', { alpha: false });
  if (!dibujo) {
    throw new SinWebgl('el navegador no ofrece un lienzo 2D');
  }
  /** @type {Plano} */
  const plano = {
    lienzo,
    dibujo,
    colores,
    geometria,
    anillos: fronteras.territorios.flatMap(({ anillos }) => anillos),
    tierra: null,
    tinte: null,
    luces: [],
    elegido: null,
    banderas: new Map(),
  };
  return {
    ponerTierra(imagen) {
      plano.tierra = /** @type {CanvasImageSource} */ (imagen);
    },
    ponerLuces(luces, elegido) {
      Object.assign(plano, { luces, elegido });
    },
    ponerBanderas(imagenes) {
      plano.banderas = /** @type {ReadonlyMap<string, HTMLImageElement>} */ (imagenes);
      return imagenes.size > 0;
    },
    pintar: (vista, elegidos) => pintarPlano(plano, vista, elegidos),
    liberar() {
      Object.assign(plano, { tierra: null, tinte: null, banderas: new Map() });
    },
  };
}
