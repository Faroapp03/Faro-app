import { giroHacia, giroPorColumnas, radioEnPixeles } from './esfera.js';
import { crearLuces } from './luces.js';
import { bufer, dibujarCon, programa, SinWebgl } from './webgl.js';

const DIVISIONES = Object.freeze({ longitud: 128, latitud: 64 });
const ESTRELLAS = Object.freeze({ cuantas: 260, semilla: 20261011 });
const TINTE_DEL_ELEGIDO = 0.5;
const OPACIDAD_DE_LAS_FRONTERAS = 0.55;

const LUZ_DE_LA_ESFERA = Object.freeze({ minima: 0.6, deFrente: 0.4 });
const PESO_DE_LA_PROFUNDIDAD = 0.5;
const PROFUNDIDAD_DE_LAS_ESTRELLAS = 0.99;

const VERTICES_DE_LA_ESFERA = `
attribute vec3 posicion;
attribute vec2 coordenada;
uniform mat3 giro;
uniform vec2 escala;
varying vec2 enLaTextura;
varying float luz;
void main() {
  vec3 punto = giro * posicion;
  enLaTextura = coordenada;
  luz = ${LUZ_DE_LA_ESFERA.minima.toFixed(1)} + ${LUZ_DE_LA_ESFERA.deFrente.toFixed(1)} * max(punto.z, 0.0);
  gl_Position = vec4(punto.x * escala.x, punto.y * escala.y, -punto.z * ${PESO_DE_LA_PROFUNDIDAD.toFixed(1)}, 1.0);
}`;
const COLOR_DE_LA_ESFERA = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D tierra;
uniform sampler2D territorios;
uniform float conTierra;
uniform vec3 colorDelMar;
uniform vec3 colorDelResalte;
uniform vec2 elegidos;
varying vec2 enLaTextura;
varying float luz;
void main() {
  vec3 color = mix(colorDelMar, texture2D(tierra, enLaTextura).rgb, conTierra);
  float territorio = floor(texture2D(territorios, enLaTextura).r * 255.0 + 0.5);
  float elegido = max(1.0 - step(0.5, abs(territorio - elegidos.x)), 1.0 - step(0.5, abs(territorio - elegidos.y)));
  gl_FragColor = vec4(mix(color, colorDelResalte, ${TINTE_DEL_ELEGIDO.toFixed(2)} * elegido) * luz, 1.0);
}`;
const VERTICES_DE_LAS_LINEAS = `
attribute vec3 posicion;
uniform mat3 giro;
uniform vec2 escala;
void main() {
  vec3 punto = giro * posicion;
  gl_Position = vec4(punto.x * escala.x, punto.y * escala.y, -punto.z * ${PESO_DE_LA_PROFUNDIDAD.toFixed(1)}, 1.0);
}`;
const VERTICES_DE_LAS_ESTRELLAS = `
attribute vec3 posicion;
uniform float tamano;
varying float brillo;
void main() {
  brillo = posicion.z;
  gl_PointSize = tamano * (0.6 + posicion.z);
  gl_Position = vec4(posicion.xy, ${PROFUNDIDAD_DE_LAS_ESTRELLAS.toFixed(2)}, 1.0);
}`;
const COLOR_PLANO = `
precision mediump float;
uniform vec4 color;
void main() { gl_FragColor = color; }`;
const COLOR_DE_LAS_ESTRELLAS = `
precision mediump float;
uniform vec3 color;
varying float brillo;
void main() { gl_FragColor = vec4(color * brillo, 1.0); }`;

/**
 * @typedef {[number, number, number]} Color
 */
/**
 * @typedef {Object} Colores
 * @property {Color} espacio
 * @property {Color} mar
 * @property {Color} frontera
 * @property {Color} resalte
 * @property {Color} resalteFilete
 * @property {Color} marca
 * @property {Color} marcaFilete
 * @property {Color} estrella
 */
/**
 * @typedef {Object} Geometria
 * @property {Float32Array<ArrayBuffer>} lineas
 * @property {Uint8Array<ArrayBuffer>} mapa
 * @property {number} ancho
 * @property {number} alto
 */
/**
 * @typedef {Object} Pintor
 * @property {(imagen: TexImageSource) => void} ponerTierra
 * @property {(luces: import('./luces.js').Luz[], elegido: string | null) => void} ponerLuces
 * @property {(imagenes: ReadonlyMap<string, CanvasImageSource>) => boolean} ponerBanderas
 * @property {(vista: import('./esfera.js').Vista, elegidos: number[]) => void} pintar
 * @property {() => void} liberar
 */

function mallaDeLaEsfera() {
  const vertices = [];
  for (let fila = 0; fila <= DIVISIONES.latitud; fila += 1) {
    const phi = Math.PI / 2 - (fila / DIVISIONES.latitud) * Math.PI;
    for (let columna = 0; columna <= DIVISIONES.longitud; columna += 1) {
      const lambda = (columna / DIVISIONES.longitud) * 2 * Math.PI - Math.PI;
      vertices.push(
        Math.cos(phi) * Math.sin(lambda),
        Math.sin(phi),
        Math.cos(phi) * Math.cos(lambda),
        columna / DIVISIONES.longitud,
        fila / DIVISIONES.latitud,
      );
    }
  }
  const indices = [];
  const ancho = DIVISIONES.longitud + 1;
  for (let fila = 0; fila < DIVISIONES.latitud; fila += 1) {
    for (let columna = 0; columna < DIVISIONES.longitud; columna += 1) {
      const esquina = fila * ancho + columna;
      indices.push(esquina, esquina + ancho, esquina + 1, esquina + 1, esquina + ancho, esquina + ancho + 1);
    }
  }
  return { vertices: Float32Array.from(vertices), indices: Uint16Array.from(indices) };
}

const MULBERRY32_INCREMENTO = 0x6d2b79f5;
const MULBERRY32_PRIMER_DESPLAZAMIENTO = 15;
const MULBERRY32_SEGUNDO_DESPLAZAMIENTO = 7;
const MULBERRY32_TERCER_DESPLAZAMIENTO = 14;
const MULBERRY32_IMPAR = 61;
const DOS_A_LA_32 = 4294967296;
const MULBERRY32 = Object.freeze({
  incremento: MULBERRY32_INCREMENTO,
  desplazamientos: Object.freeze(
    /** @type {const} */ ([
      MULBERRY32_PRIMER_DESPLAZAMIENTO,
      MULBERRY32_SEGUNDO_DESPLAZAMIENTO,
      MULBERRY32_TERCER_DESPLAZAMIENTO,
    ]),
  ),
  impar: MULBERRY32_IMPAR,
  dosALa32: DOS_A_LA_32,
});
const BRILLO_DE_ESTRELLA = Object.freeze({ minimo: 0.25, rango: 0.75, exponente: 3 });
const TAMANO_DE_ESTRELLA_CSS = 1.6;
const COMPONENTES_3D = 3;

function estrellas() {
  /** @type {number} */
  let estado = ESTRELLAS.semilla;
  const azar = () => {
    estado = (estado + MULBERRY32.incremento) | 0;
    let mezcla = Math.imul(estado ^ (estado >>> MULBERRY32.desplazamientos[0]), 1 | estado);
    mezcla =
      (mezcla + Math.imul(mezcla ^ (mezcla >>> MULBERRY32.desplazamientos[1]), MULBERRY32.impar | mezcla)) ^ mezcla;
    return ((mezcla ^ (mezcla >>> MULBERRY32.desplazamientos[2])) >>> 0) / MULBERRY32.dosALa32;
  };
  const puntos = [];
  for (let i = 0; i < ESTRELLAS.cuantas; i += 1) {
    puntos.push(
      azar() * 2 - 1,
      azar() * 2 - 1,
      BRILLO_DE_ESTRELLA.minimo + azar() ** BRILLO_DE_ESTRELLA.exponente * BRILLO_DE_ESTRELLA.rango,
    );
  }
  return Float32Array.from(puntos);
}

/**
 * @param {WebGLRenderingContext} gl
 * @param {boolean} suave
 */
function textura(gl, suave) {
  const creada = gl.createTexture();
  try {
    gl.bindTexture(gl.TEXTURE_2D, creada);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, suave ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, suave ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return creada;
  } catch (error) {
    gl.deleteTexture(creada);
    throw error;
  }
}

/**
 * @param {WebGLRenderingContext} gl
 * @param {Geometria} geometria
 * @param {WebGLTexture | null} destino
 */
function subirMapa(gl, { mapa, ancho, alto }, destino) {
  gl.bindTexture(gl.TEXTURE_2D, destino);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, ancho, alto, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, mapa);
}

/**
 * @typedef {Object} Dibujos
 * @property {WebGLRenderingContext} gl
 * @property {HTMLCanvasElement} lienzo
 * @property {Record<'esfera' | 'lineas' | 'cielo', ReturnType<typeof programa>>} programas
 * @property {Record<'malla' | 'triangulos' | 'lineas' | 'estrellas', WebGLBuffer | null>} buferes
 * @property {Record<'tierra' | 'territorios', WebGLTexture | null>} texturas
 * @property {Colores} colores
 * @property {{ conTierra: number }} estado
 * @property {number} triangulos
 * @property {ReturnType<typeof crearLuces>} luces
 */

/** @param {Dibujos} dibujos */
function pintarCielo({ gl, lienzo, programas, buferes, colores }) {
  const { cielo } = programas;
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(cielo.enlazado);
  gl.uniform1f(
    cielo.variable('tamano'),
    Math.max(1, lienzo.width / Math.max(1, lienzo.clientWidth)) * TAMANO_DE_ESTRELLA_CSS,
  );
  gl.uniform3fv(cielo.variable('color'), colores.estrella);
  const enlace = { atributo: cielo.atributo('posicion'), bufer: buferes.estrellas, componentes: 3 };
  dibujarCon(gl, [enlace], () => gl.drawArrays(gl.POINTS, 0, ESTRELLAS.cuantas));
}

/**
 * @param {Dibujos} dibujos
 * @param {{ giro: Float32Array, escala: number[] }} vista
 * @param {number[]} elegidos
 */
function pintarEsfera({ gl, programas, buferes, texturas, colores, estado, triangulos }, vista, elegidos) {
  const { esfera } = programas;
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.useProgram(esfera.enlazado);
  gl.uniformMatrix3fv(esfera.variable('giro'), false, vista.giro);
  gl.uniform2fv(esfera.variable('escala'), vista.escala);
  gl.uniform1f(esfera.variable('conTierra'), estado.conTierra);
  gl.uniform3fv(esfera.variable('colorDelMar'), colores.mar);
  gl.uniform3fv(esfera.variable('colorDelResalte'), colores.resalte);
  gl.uniform2f(esfera.variable('elegidos'), elegidos[0] ?? -1, elegidos[1] ?? -1);
  for (const [unidad, nombre] of /** @type {const} */ ([
    [0, 'tierra'],
    [1, 'territorios'],
  ])) {
    gl.activeTexture(gl.TEXTURE0 + unidad);
    gl.bindTexture(gl.TEXTURE_2D, texturas[nombre]);
    gl.uniform1i(esfera.variable(nombre), unidad);
  }
  const enlaces = [
    { atributo: esfera.atributo('posicion'), bufer: buferes.malla, componentes: 3, paso: 5 },
    { atributo: esfera.atributo('coordenada'), bufer: buferes.malla, componentes: 2, paso: 5, desde: 3 },
  ];
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buferes.triangulos);
  dibujarCon(gl, enlaces, () => gl.drawElements(gl.TRIANGLES, triangulos, gl.UNSIGNED_SHORT, 0));
}

/**
 * @param {Dibujos} dibujos
 * @param {{ giro: Float32Array, escala: number[] }} vista
 * @param {number} puntos
 */
function pintarFronteras({ gl, programas, buferes, colores }, vista, puntos) {
  const { lineas } = programas;
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(lineas.enlazado);
  gl.uniformMatrix3fv(lineas.variable('giro'), false, vista.giro);
  gl.uniform2fv(lineas.variable('escala'), vista.escala);
  const [rojo = 1, verde = 1, azul = 1] = colores.frontera;
  gl.uniform4f(lineas.variable('color'), rojo, verde, azul, OPACIDAD_DE_LAS_FRONTERAS);
  const enlace = { atributo: lineas.atributo('posicion'), bufer: buferes.lineas, componentes: 3 };
  dibujarCon(gl, [enlace], () => gl.drawArrays(gl.LINES, 0, puntos));
  gl.disable(gl.BLEND);
}

/**
 * @param {Dibujos} dibujos
 * @param {import('./esfera.js').Vista} vista
 * @param {number[]} elegidos
 * @param {number} puntos
 */
function pintarFotograma(dibujos, vista, elegidos, puntos) {
  const { gl, lienzo, colores } = dibujos;
  const [ancho, alto] = [lienzo.width, lienzo.height];
  const radio = radioEnPixeles(ancho, alto, vista.zoom);
  const enLaTarjeta = {
    giro: giroPorColumnas(giroHacia(vista.centro)),
    escala: [(2 * radio) / ancho, (2 * radio) / alto],
  };
  gl.viewport(0, 0, ancho, alto);
  gl.clearColor(colores.espacio[0] ?? 0, colores.espacio[1] ?? 0, colores.espacio[2] ?? 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  pintarCielo(dibujos);
  pintarEsfera(dibujos, enLaTarjeta, elegidos);
  pintarFronteras(dibujos, enLaTarjeta, puntos);
  dibujos.luces.pintar(enLaTarjeta, Math.max(1, ancho / Math.max(1, lienzo.clientWidth)));
}

/**
 * @typedef {{ programasCreados: WebGLProgram[], buferesCreados: (WebGLBuffer | null)[],
 * texturasCreadas: (WebGLTexture | null)[], luces: ReturnType<typeof crearLuces> | null, liberado: boolean }} Propios
 */

/**
 * @param {WebGLRenderingContext} gl
 * @param {Propios} propios
 */
function liberarPropios(gl, propios) {
  if (propios.liberado) {
    return;
  }
  propios.liberado = true;
  propios.luces?.liberar();
  gl.useProgram(null);
  for (const uno of propios.programasCreados) {
    gl.deleteProgram(uno);
  }
  for (const uno of propios.buferesCreados) {
    gl.deleteBuffer(uno);
  }
  for (const una of propios.texturasCreadas) {
    gl.deleteTexture(una);
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
}

/**
 * @param {WebGLRenderingContext} gl
 * @param {Propios} propios
 */
function constructoresDe(gl, propios) {
  /** @param {string} vertices @param {string} color */
  const crearPrograma = (vertices, color) => {
    const uno = programa(gl, vertices, color);
    propios.programasCreados.push(uno.enlazado);
    return uno;
  };
  /** @param {BufferSource} datos @param {number} [destino] */
  const crearBufer = (datos, destino) => {
    const uno = bufer(gl, datos, destino);
    propios.buferesCreados.push(uno);
    return uno;
  };
  /** @param {boolean} suave */
  const crearTextura = (suave) => {
    const una = textura(gl, suave);
    propios.texturasCreadas.push(una);
    return una;
  };
  return { crearPrograma, crearBufer, crearTextura };
}

/** @param {Dibujos} dibujos @param {Geometria} geometria @param {() => void} liberar @returns {Pintor} */
function interfazDelPintor(dibujos, geometria, liberar) {
  return {
    ponerTierra(imagen) {
      dibujos.gl.bindTexture(dibujos.gl.TEXTURE_2D, dibujos.texturas.tierra);
      dibujos.gl.texImage2D(dibujos.gl.TEXTURE_2D, 0, dibujos.gl.RGB, dibujos.gl.RGB, dibujos.gl.UNSIGNED_BYTE, imagen);
      dibujos.gl.generateMipmap(dibujos.gl.TEXTURE_2D);
      dibujos.estado.conTierra = 1;
    },
    ponerLuces: dibujos.luces.poner,
    ponerBanderas: dibujos.luces.ponerBanderas,
    pintar: (vista, elegidos) => pintarFotograma(dibujos, vista, elegidos, geometria.lineas.length / COMPONENTES_3D),
    liberar,
  };
}

/**
 * @param {HTMLCanvasElement} lienzo
 * @param {Geometria} geometria
 * @param {Colores} colores
 * @returns {Pintor}
 */
export function crearPintor(lienzo, geometria, colores) {
  const gl = lienzo.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) {
    throw new SinWebgl('el navegador no ofrece WebGL');
  }
  /** @type {Propios} */
  const propios = { programasCreados: [], buferesCreados: [], texturasCreadas: [], luces: null, liberado: false };
  const liberar = () => liberarPropios(gl, propios);
  const { crearPrograma, crearBufer, crearTextura } = constructoresDe(gl, propios);
  try {
    const programas = {
      esfera: crearPrograma(VERTICES_DE_LA_ESFERA, COLOR_DE_LA_ESFERA),
      lineas: crearPrograma(VERTICES_DE_LAS_LINEAS, COLOR_PLANO),
      cielo: crearPrograma(VERTICES_DE_LAS_ESTRELLAS, COLOR_DE_LAS_ESTRELLAS),
    };
    const malla = mallaDeLaEsfera();
    const buferes = {
      malla: crearBufer(malla.vertices),
      triangulos: crearBufer(malla.indices, gl.ELEMENT_ARRAY_BUFFER),
      lineas: crearBufer(geometria.lineas),
      estrellas: crearBufer(estrellas()),
    };
    const texturas = { tierra: crearTextura(true), territorios: crearTextura(false) };
    subirMapa(gl, geometria, texturas.territorios);
    const estado = { conTierra: 0 };
    const luces = crearLuces(gl, colores);
    propios.luces = luces;
    const dibujos = {
      gl,
      lienzo,
      programas,
      buferes,
      texturas,
      colores,
      estado,
      triangulos: malla.indices.length,
      luces,
    };
    return interfazDelPintor(dibujos, geometria, liberar);
  } catch (error) {
    liberar();
    throw error;
  }
}
