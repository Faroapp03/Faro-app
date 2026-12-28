import { compararPorCodigo } from './orden.js';

const MAXIMO_INT8 = 127;
const EXPONENTE_MINIMO_NORMAL_FLOAT64 = -1022;
const MINIMO_NORMAL_FLOAT64 = 2 ** EXPONENTE_MINIMO_NORMAL_FLOAT64;
const BYTES_POR_TROZO = 0x8000;

export interface VectoresGuardados {
  modelo: string;
  dimensiones: number;
  ids: string[];
  escalas: number[];
  datos: string;
}

export interface IndiceVectores {
  modelo: string;
  ids: string[];
  dimensiones: number;
  componentes: Int8Array;
  escalas: readonly number[];
  longitudes: Float64Array;
}

const indicesCargados = new WeakMap<VectoresGuardados, IndiceVectores>();

function sumaCuadradosDe(vector: ArrayLike<number>): number {
  let sumaCuadrados = 0;
  for (let i = 0; i < vector.length; i++) {
    sumaCuadrados += (vector[i] as number) * (vector[i] as number);
  }
  return sumaCuadrados;
}

function normalizacionDe<Vector extends ArrayLike<number>>(
  vector: Vector,
): { vector: Vector | Float64Array; longitud: number } {
  const cuadrados = sumaCuadradosDe(vector);
  const longitud = Math.sqrt(cuadrados) || 1;
  if (Number.isNaN(cuadrados) || (Number.isFinite(cuadrados) && cuadrados >= MINIMO_NORMAL_FLOAT64)) {
    return { vector, longitud };
  }
  let maximo = 0;
  for (let i = 0; i < vector.length; i++) {
    const valor = vector[i] as number;
    if (!Number.isFinite(valor)) {
      return { vector, longitud };
    }
    maximo = Math.max(maximo, Math.abs(valor));
  }
  if (maximo === 0) {
    return { vector, longitud };
  }
  const escalado = Float64Array.from(vector, (valor) => valor / maximo);
  return { vector: escalado, longitud: Math.sqrt(sumaCuadradosDe(escalado)) || 1 };
}

function componente(indice: IndiceVectores, posicion: number, j: number): number {
  return Math.fround(
    Math.fround(
      (indice.componentes[posicion * indice.dimensiones + j] as number) * (indice.escalas[posicion] as number),
    ) / (indice.longitudes[posicion] as number),
  );
}

function longitudes(componentes: Int8Array, escalas: readonly number[], dimensiones: number): Float64Array {
  const resultado = new Float64Array(escalas.length);
  for (let i = 0; i < escalas.length; i++) {
    let sumaCuadrados = 0;
    for (let j = 0; j < dimensiones; j++) {
      const valor = (componentes[i * dimensiones + j] as number) * (escalas[i] as number);
      sumaCuadrados += valor * valor;
    }
    resultado[i] = Math.sqrt(sumaCuadrados) || 1;
  }
  return resultado;
}

function enBase64(componentes: Int8Array): string {
  const bytes = new Uint8Array(componentes.buffer, componentes.byteOffset, componentes.byteLength);
  let binario = '';
  for (let inicio = 0; inicio < bytes.length; inicio += BYTES_POR_TROZO) {
    binario += String.fromCharCode(...bytes.subarray(inicio, inicio + BYTES_POR_TROZO));
  }
  return btoa(binario);
}

export function cuantizar(vectores: readonly (readonly number[])[]): { escalas: number[]; bytes: Int8Array } {
  if (vectores.length === 0) {
    throw new Error('No hay vectores que cuantizar');
  }
  const dimensiones = (vectores[0] as readonly number[]).length;
  for (const [i, vector] of vectores.entries()) {
    if (vector.length !== dimensiones) {
      throw new Error(`El vector ${i} tiene ${vector.length} dimensiones y el primero ${dimensiones}`);
    }
  }
  const bytes = new Int8Array(vectores.length * dimensiones);
  const escalas: number[] = [];
  for (const [i, vector] of vectores.entries()) {
    const { vector: base, longitud } = normalizacionDe(vector);
    let maximo = -Infinity;
    for (const valor of base) {
      maximo = Math.max(maximo, Math.abs(valor / longitud));
    }
    maximo = maximo || 1;
    escalas.push(maximo / MAXIMO_INT8);
    for (const [j, valor] of base.entries()) {
      bytes[i * dimensiones + j] = Math.round((valor / longitud / maximo) * MAXIMO_INT8);
    }
  }
  return { escalas, bytes };
}

function binarioDe(guardados: VectoresGuardados): string {
  try {
    return atob(guardados.datos);
  } catch {
    throw new Error(`Vectores de ${guardados.modelo}: los datos no son base64`);
  }
}

function comprobarCoherencia(guardados: VectoresGuardados, bytes: number): void {
  const { modelo, ids, dimensiones, escalas } = guardados;
  if (!Number.isInteger(dimensiones) || dimensiones <= 0) {
    throw new Error(`Vectores de ${modelo}: ${dimensiones} no es un número de dimensiones`);
  }
  if (escalas.length !== ids.length) {
    throw new Error(`Vectores de ${modelo}: ${escalas.length} escalas para ${ids.length} identificadores`);
  }
  if (bytes !== ids.length * dimensiones) {
    throw new Error(`Vectores de ${modelo}: ${bytes} bytes para ${ids.length} × ${dimensiones}`);
  }
}

export function cargarIndice(guardados: VectoresGuardados): IndiceVectores {
  const cargado = indicesCargados.get(guardados);
  if (cargado) {
    return cargado;
  }
  const binario = binarioDe(guardados);
  comprobarCoherencia(guardados, binario.length);
  const componentes = new Int8Array(binario.length);
  for (let i = 0; i < binario.length; i++) {
    componentes[i] = binario.charCodeAt(i);
  }
  const { modelo, ids, dimensiones, escalas } = guardados;
  const indice = {
    modelo,
    ids,
    dimensiones,
    componentes,
    escalas,
    longitudes: longitudes(componentes, escalas, dimensiones),
  };
  indicesCargados.set(guardados, indice);
  return indice;
}

function textoDesdeElIndice(vectores: object, indice: IndiceVectores): void {
  Object.defineProperty(vectores, 'datos', {
    enumerable: true,
    configurable: true,
    get: (): string => enBase64(indice.componentes),
  });
}

export function sinTextoEnBase64(guardados: VectoresGuardados): VectoresGuardados {
  const indice = cargarIndice(guardados);
  const { datos: _texto, ...resto } = guardados;
  const compactos: VectoresGuardados = { ...resto, datos: '' };
  textoDesdeElIndice(compactos, indice);
  indicesCargados.set(compactos, indice);
  return compactos;
}

export function soltarTextoEnBase64(guardados: VectoresGuardados): void {
  textoDesdeElIndice(guardados, cargarIndice(guardados));
}

export function normalizarVector(vector: ArrayLike<number>): Float32Array {
  const { vector: base, longitud } = normalizacionDe(vector);
  return Float32Array.from(base, (valor) => valor / longitud);
}

export function vectorDe(indice: IndiceVectores, id: string): Float32Array | null {
  const posicion = indice.ids.indexOf(id);
  if (posicion < 0) {
    return null;
  }
  return Float32Array.from({ length: indice.dimensiones }, (_elemento, j) => componente(indice, posicion, j));
}

export function similitudCon(indice: IndiceVectores, posicion: number, consulta: Float32Array): number {
  let similitud = 0;
  for (let j = 0; j < indice.dimensiones; j++) {
    similitud += componente(indice, posicion, j) * (consulta[j] as number);
  }
  return similitud;
}

export function masParecidas(
  indice: IndiceVectores,
  consulta: Float32Array,
  cuantas: number,
  descartar: (id: string) => boolean = () => false,
): { id: string; similitud: number }[] {
  if (consulta.length !== indice.dimensiones) {
    throw new Error(`El vector de consulta tiene ${consulta.length} dimensiones y el índice ${indice.dimensiones}`);
  }
  const puntuadas: { id: string; similitud: number }[] = [];
  for (const [posicion, id] of indice.ids.entries()) {
    if (!descartar(id)) {
      puntuadas.push({ id, similitud: similitudCon(indice, posicion, consulta) });
    }
  }
  return puntuadas.sort((a, b) => b.similitud - a.similitud || compararPorCodigo(a.id, b.id)).slice(0, cuantas);
}
