import { esListaDe, esNumero, esObjeto, esOpcional, esTexto } from '../json.js';
import { GRADOS, puntoDeLaEsfera } from './esfera.js';

const VERSION = '1';
const CODIGO = /^[A-Z0-9]{3,4}$/;
const MAXIMO_DE_TERRITORIOS = 255;
export const TRAMO_MAXIMO_GRADOS = 1;
export const ALTURA_DE_LAS_FRONTERAS = 1.0015;
const CENTRO_DEL_PIXEL = 0.5;
const NUMEROS_POR_PUNTO = 2;
const PUNTOS_MINIMOS_DEL_ANILLO = 3;
const BORDE_DEL_MAPA = Object.freeze({ longitud: 179.99, latitud: -89.99 });

/**
 * @typedef {Object} TerritorioDelMapa
 * @property {string} codigo
 * @property {import('./esfera.js').Coordenadas} centro
 * @property {string | null} dentroDe
 * @property {Float64Array[]} anillos
 * @property {{ oeste: number, este: number, sur: number, norte: number }} caja
 */
/**
 * @typedef {{ territorios: TerritorioDelMapa[] }} Fronteras
 */

export class FronterasInvalidas extends Error {
  /** @override */
  name = 'FronterasInvalidas';
}

/** @param {unknown} valor @returns {valor is number} */
function esEntero(valor) {
  return Number.isInteger(valor);
}

const ES_LISTA_DE_ENTEROS = esListaDe(esEntero);

/**
 * @param {unknown} valor
 * @returns {valor is number[]}
 */
function esAnilloCodificado(valor) {
  return (
    ES_LISTA_DE_ENTEROS(valor) &&
    valor.length >= PUNTOS_MINIMOS_DEL_ANILLO * NUMEROS_POR_PUNTO &&
    valor.length % NUMEROS_POR_PUNTO === 0
  );
}

const ES_LISTA_DE_ANILLOS = esListaDe(esAnilloCodificado);

/**
 * @param {unknown} valor
 * @returns {valor is { codigo: string, centro: number[], dentro_de?: string, anillos: number[][] }}
 */
function esTerritorioCodificado(valor) {
  return (
    esObjeto(valor) &&
    esTexto(valor.codigo) &&
    CODIGO.test(valor.codigo) &&
    esListaDe(esNumero)(valor.centro) &&
    valor.centro.length === 2 &&
    esOpcional(esTexto)(valor.dentro_de) &&
    ES_LISTA_DE_ANILLOS(valor.anillos) &&
    valor.anillos.length > 0
  );
}

/**
 * @param {number[]} codificado
 * @param {number} escala
 * @returns {Float64Array}
 */
function descodificar(codificado, escala) {
  const anillo = new Float64Array(codificado.length);
  let [longitud, latitud] = [0, 0];
  for (let i = 0; i < codificado.length; i += NUMEROS_POR_PUNTO) {
    longitud += codificado[i] ?? 0;
    latitud += codificado[i + 1] ?? 0;
    anillo[i] = longitud / escala;
    anillo[i + 1] = latitud / escala;
  }
  return anillo;
}

/**
 * @param {readonly Float64Array[]} anillos
 * @returns {TerritorioDelMapa['caja']}
 */
function cajaDe(anillos) {
  const { mediaVuelta, polo } = GRADOS;
  /** @type {TerritorioDelMapa['caja']} */
  const caja = { oeste: mediaVuelta, este: -mediaVuelta, sur: polo, norte: -polo };
  for (const anillo of anillos) {
    for (let i = 0; i < anillo.length; i += NUMEROS_POR_PUNTO) {
      const longitud = anillo[i] ?? 0;
      const latitud = anillo[i + 1] ?? 0;
      caja.oeste = Math.min(caja.oeste, longitud);
      caja.este = Math.max(caja.este, longitud);
      caja.sur = Math.min(caja.sur, latitud);
      caja.norte = Math.max(caja.norte, latitud);
    }
  }
  return caja;
}

/**
 * @param {{ codigo: string, centro: number[], dentro_de?: string, anillos: number[][] }} territorio
 * @param {number} escala
 * @returns {TerritorioDelMapa}
 */
function territorioDelMapa({ codigo, centro, dentro_de: dentroDe, anillos }, escala) {
  const descodificados = anillos.map((anillo) => descodificar(anillo, escala));
  const [longitud = 0, latitud = 0] = centro;
  return {
    codigo,
    centro: { longitud, latitud },
    dentroDe: dentroDe ?? null,
    anillos: descodificados,
    caja: cajaDe(descodificados),
  };
}

/**
 * @param {Float64Array} anillo
 * @param {number} longitud
 * @param {number} latitud
 * @returns {boolean}
 */
function dentroDelAnillo(anillo, longitud, latitud) {
  let dentro = false;
  for (let i = 0, j = anillo.length - NUMEROS_POR_PUNTO; i < anillo.length; j = i, i += NUMEROS_POR_PUNTO) {
    const xi = anillo[i] ?? 0;
    const yi = anillo[i + 1] ?? 0;
    const xj = anillo[j] ?? 0;
    const yj = anillo[j + 1] ?? 0;
    if (yi > latitud !== yj > latitud && longitud < ((xj - xi) * (latitud - yi)) / (yj - yi) + xi) {
      dentro = !dentro;
    }
  }
  return dentro;
}

/**
 * @param {TerritorioDelMapa} territorio
 * @param {number} latitud
 * @returns {number[]}
 */
function crucesEn(territorio, latitud) {
  const cruces = [];
  for (const anillo of territorio.anillos) {
    for (let i = 0, j = anillo.length - NUMEROS_POR_PUNTO; i < anillo.length; j = i, i += NUMEROS_POR_PUNTO) {
      const xi = anillo[i] ?? 0;
      const yi = anillo[i + 1] ?? 0;
      const xj = anillo[j] ?? 0;
      const yj = anillo[j + 1] ?? 0;
      if (yi > latitud !== yj > latitud) {
        cruces.push(((xj - xi) * (latitud - yi)) / (yj - yi) + xi);
      }
    }
  }
  return cruces.sort((a, b) => a - b);
}

/**
 * @param {{ pixeles: Uint8Array, ancho: number }} mapa
 * @param {number} fila
 * @param {{ oeste: number, este: number }} tramo
 * @param {{ indice: number, soloSobre: number }} pintura
 */
function pintarTramo({ pixeles, ancho }, fila, { oeste, este }, { indice, soloSobre }) {
  const desde = Math.max(0, Math.ceil(((oeste + GRADOS.mediaVuelta) / GRADOS.vuelta) * ancho - CENTRO_DEL_PIXEL));
  const hasta = Math.min(
    ancho - 1,
    Math.floor(((este + GRADOS.mediaVuelta) / GRADOS.vuelta) * ancho - CENTRO_DEL_PIXEL),
  );
  for (let columna = desde; columna <= hasta; columna += 1) {
    const pixel = fila * ancho + columna;
    if (!soloSobre || pixeles[pixel] === soloSobre) {
      pixeles[pixel] = indice;
    }
  }
}

/**
 * @param {{ pixeles: Uint8Array, ancho: number, alto: number }} mapa
 * @param {TerritorioDelMapa} territorio
 * @param {{ indice: number, soloSobre: number }} pintura
 */
function pintarTerritorio(mapa, territorio, pintura) {
  const { polo, mediaVuelta } = GRADOS;
  const filaNorte = Math.max(0, Math.floor(((polo - territorio.caja.norte) / mediaVuelta) * mapa.alto));
  const filaSur = Math.min(mapa.alto - 1, Math.ceil(((polo - territorio.caja.sur) / mediaVuelta) * mapa.alto));
  for (let fila = filaNorte; fila <= filaSur; fila += 1) {
    const cruces = crucesEn(territorio, polo - ((fila + CENTRO_DEL_PIXEL) / mapa.alto) * mediaVuelta);
    for (let par = 0; par + 1 < cruces.length; par += NUMEROS_POR_PUNTO) {
      pintarTramo(mapa, fila, { oeste: cruces[par] ?? 0, este: cruces[par + 1] ?? 0 }, pintura);
    }
  }
}

/** @param {number[]} tramo */
function esCorteDelMapa([x1 = 0, y1 = 0, x2 = 0, y2 = 0]) {
  return (
    (Math.abs(x1) >= BORDE_DEL_MAPA.longitud && Math.abs(x2) >= BORDE_DEL_MAPA.longitud && x1 === x2) ||
    (y1 <= BORDE_DEL_MAPA.latitud && y2 <= BORDE_DEL_MAPA.latitud)
  );
}

/** @param {number[]} lado @param {number[]} salida */
function anadirTramos([x1 = 0, y1 = 0, x2 = 0, y2 = 0], salida) {
  const partes = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / TRAMO_MAXIMO_GRADOS));
  for (let parte = 0; parte < partes; parte += 1) {
    for (const fraccion of [parte / partes, (parte + 1) / partes]) {
      const punto = puntoDeLaEsfera(x1 + (x2 - x1) * fraccion, y1 + (y2 - y1) * fraccion);
      salida.push(...punto.map((coordenada) => coordenada * ALTURA_DE_LAS_FRONTERAS));
    }
  }
}

/**
 * @param {number} longitud
 * @param {number} latitud
 * @returns {boolean}
 */
function enLaTierra(longitud, latitud) {
  return Math.abs(longitud) <= GRADOS.mediaVuelta && Math.abs(latitud) <= GRADOS.polo;
}

/**
 * @param {unknown} valor
 * @returns {Fronteras}
 */
export function leerFronteras(valor) {
  if (
    !esObjeto(valor) ||
    valor.version !== VERSION ||
    !esNumero(valor.escala) ||
    !Number.isFinite(valor.escala) ||
    valor.escala <= 0
  ) {
    throw new FronterasInvalidas(`se esperaba la versión ${VERSION} de fronteras.json con su escala`);
  }
  const { escala, territorios } = valor;
  if (!esListaDe(esTerritorioCodificado)(territorios) || territorios.length > MAXIMO_DE_TERRITORIOS) {
    throw new FronterasInvalidas(`fronteras.json: hasta ${MAXIMO_DE_TERRITORIOS} territorios con su forma`);
  }
  const leidos = territorios.map((territorio) => territorioDelMapa(territorio, escala));
  const codigos = new Set(leidos.map(({ codigo }) => codigo));
  if (codigos.size !== leidos.length) {
    throw new FronterasInvalidas('fronteras.json repite un código');
  }
  const perdido = leidos.find(({ dentroDe }) => dentroDe !== null && !codigos.has(dentroDe));
  if (perdido) {
    throw new FronterasInvalidas(`${perdido.codigo} está dentro de ${perdido.dentroDe}, que no existe`);
  }
  const padres = new Map(leidos.map(({ codigo, dentroDe }) => [codigo, dentroDe]));
  const anidado = leidos.find(({ dentroDe }) => dentroDe !== null && padres.get(dentroDe) !== null);
  if (anidado) {
    throw new FronterasInvalidas(`${anidado.codigo} está dentro de ${anidado.dentroDe}, que ya está dentro de otro`);
  }
  const fuera = leidos.find(
    ({ centro, caja }) =>
      !enLaTierra(centro.longitud, centro.latitud) ||
      !enLaTierra(caja.oeste, caja.sur) ||
      !enLaTierra(caja.este, caja.norte),
  );
  if (fuera) {
    throw new FronterasInvalidas(`${fuera.codigo} tiene coordenadas fuera de la Tierra`);
  }
  return { territorios: [...leidos.filter(({ dentroDe }) => dentroDe), ...leidos.filter(({ dentroDe }) => !dentroDe)] };
}

/**
 * @param {Fronteras} fronteras
 * @param {import('./esfera.js').Coordenadas} coordenadas
 * @returns {TerritorioDelMapa | null}
 */
export function territorioEn({ territorios }, { longitud, latitud }) {
  for (const territorio of territorios) {
    const { oeste, este, sur, norte } = territorio.caja;
    if (longitud < oeste || longitud > este || latitud < sur || latitud > norte) {
      continue;
    }
    const cruzados = territorio.anillos.filter((anillo) => dentroDelAnillo(anillo, longitud, latitud)).length;
    if (cruzados % 2 === 1) {
      return territorio;
    }
  }
  return null;
}

/**
 * @param {Fronteras} fronteras
 * @param {number} ancho
 * @param {number} alto
 * @returns {{ pixeles: Uint8Array<ArrayBuffer>, indices: Map<string, number> }}
 */
export function mapaDeTerritorios({ territorios }, ancho, alto) {
  const mapa = { pixeles: new Uint8Array(ancho * alto), ancho, alto };
  const indices = new Map(territorios.map(({ codigo }, i) => [codigo, i + 1]));
  const ordenados = [
    ...territorios.filter(({ dentroDe }) => !dentroDe),
    ...territorios.filter(({ dentroDe }) => dentroDe),
  ];
  for (const territorio of ordenados) {
    const soloSobre = territorio.dentroDe ? (indices.get(territorio.dentroDe) ?? 0) : 0;
    pintarTerritorio(mapa, territorio, { indice: indices.get(territorio.codigo) ?? 0, soloSobre });
  }
  return { pixeles: mapa.pixeles, indices };
}

/**
 * @param {Fronteras} fronteras
 * @returns {Float32Array<ArrayBuffer>}
 */
export function lineasDeFronteras({ territorios }) {
  /** @type {number[]} */
  const salida = [];
  for (const anillo of territorios.flatMap(({ anillos }) => anillos)) {
    for (let i = 0, j = anillo.length - 2; i < anillo.length; j = i, i += 2) {
      const lado = [anillo[j] ?? 0, anillo[j + 1] ?? 0, anillo[i] ?? 0, anillo[i + 1] ?? 0];
      if (!esCorteDelMapa(lado)) {
        anadirTramos(lado, salida);
      }
    }
  }
  return Float32Array.from(salida);
}
