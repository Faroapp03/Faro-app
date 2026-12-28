export class SinWebgl extends Error {
  /** @override */
  name = 'SinWebgl';
}

const BYTES_POR_NUMERO = Float32Array.BYTES_PER_ELEMENT;

/**
 * @param {WebGLRenderingContext} gl
 * @param {string} vertices
 * @param {string} color
 * @returns {{ enlazado: WebGLProgram, variable: (nombre: string) => WebGLUniformLocation | null,
 *   atributo: (nombre: string) => number }}
 */
export function programa(gl, vertices, color) {
  const enlazado = gl.createProgram();
  if (!enlazado) {
    throw new SinWebgl('no se pudo crear un programa');
  }
  /** @type {WebGLShader[]} */
  const partes = [];
  let entregado = false;
  try {
    for (const [tipo, fuente] of /** @type {const} */ ([
      [gl.VERTEX_SHADER, vertices],
      [gl.FRAGMENT_SHADER, color],
    ])) {
      const parte = gl.createShader(tipo);
      if (!parte) {
        throw new SinWebgl('no se pudo crear un programa');
      }
      partes.push(parte);
      gl.shaderSource(parte, fuente);
      gl.compileShader(parte);
      if (!gl.getShaderParameter(parte, gl.COMPILE_STATUS)) {
        throw new SinWebgl(gl.getShaderInfoLog(parte) ?? '');
      }
      gl.attachShader(enlazado, parte);
    }
    gl.linkProgram(enlazado);
    if (!gl.getProgramParameter(enlazado, gl.LINK_STATUS)) {
      throw new SinWebgl(gl.getProgramInfoLog(enlazado) ?? '');
    }
    entregado = true;
    /** @param {string} nombre */
    const variable = (nombre) => gl.getUniformLocation(enlazado, nombre);
    return { enlazado, variable, atributo: (/** @type {string} */ nombre) => gl.getAttribLocation(enlazado, nombre) };
  } finally {
    for (const parte of partes) {
      gl.deleteShader(parte);
    }
    if (!entregado) {
      gl.deleteProgram(enlazado);
    }
  }
}

/**
 * @param {WebGLRenderingContext} gl
 * @param {BufferSource} datos
 * @param {number} [destino]
 * @returns {WebGLBuffer | null}
 */
export function bufer(gl, datos, destino = gl.ARRAY_BUFFER) {
  const creado = gl.createBuffer();
  try {
    gl.bindBuffer(destino, creado);
    gl.bufferData(destino, datos, gl.STATIC_DRAW);
    return creado;
  } catch (error) {
    gl.deleteBuffer(creado);
    throw error;
  }
}

/**
 * @param {WebGLRenderingContext} gl
 * @param {number} atributo
 * @param {{ bufer: WebGLBuffer | null, componentes: number, paso?: number, desde?: number }} forma
 */
function enlazarAtributo(gl, atributo, { bufer: datos, componentes, paso = componentes, desde = 0 }) {
  gl.bindBuffer(gl.ARRAY_BUFFER, datos);
  gl.enableVertexAttribArray(atributo);
  gl.vertexAttribPointer(atributo, componentes, gl.FLOAT, false, paso * BYTES_POR_NUMERO, desde * BYTES_POR_NUMERO);
}

/**
 * @param {WebGLRenderingContext} gl
 * @param {{ atributo: number, bufer: WebGLBuffer | null, componentes: number, paso?: number, desde?: number }[]} enlaces
 * @param {() => void} dibujar
 */
export function dibujarCon(gl, enlaces, dibujar) {
  for (const { atributo, ...forma } of enlaces) {
    enlazarAtributo(gl, atributo, forma);
  }
  dibujar();
  for (const { atributo } of enlaces) {
    gl.disableVertexAttribArray(atributo);
  }
}
