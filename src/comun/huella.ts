const POSICION_RESUMEN = Object.freeze({ a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 6, k: 7 });

const BITS_PALABRA = 32;
const BYTES_PALABRA = 4;
const BYTES_BLOQUE = 64;
const PALABRAS_BLOQUE = 16;
const VUELTAS = 64;
const BYTES_LONGITUD = 8;
const DISTANCIA_2 = 2;
const DISTANCIA_7 = 7;
const DISTANCIA_15 = 15;
const BITS_POR_BYTE = 8;
const BYTE_DE_RELLENO = 0x80;
const BASE_HEX = 16;
const HEX_POR_PALABRA = 8;
const CIFRAS_DE_LA_HUELLA_CORTA = 16;
function tabla(palabras: string): number[] {
  return palabras.split(' ').map((palabra) => Number.parseInt(palabra, BASE_HEX));
}

const K = new Uint32Array(
  tabla(
    '428a2f98 71374491 b5c0fbcf e9b5dba5 3956c25b 59f111f1 923f82a4 ab1c5ed5 ' +
      'd807aa98 12835b01 243185be 550c7dc3 72be5d74 80deb1fe 9bdc06a7 c19bf174 ' +
      'e49b69c1 efbe4786 0fc19dc6 240ca1cc 2de92c6f 4a7484aa 5cb0a9dc 76f988da ' +
      '983e5152 a831c66d b00327c8 bf597fc7 c6e00bf3 d5a79147 06ca6351 14292967 ' +
      '27b70a85 2e1b2138 4d2c6dfc 53380d13 650a7354 766a0abb 81c2c92e 92722c85 ' +
      'a2bfe8a1 a81a664b c24b8b70 c76c51a3 d192e819 d6990624 f40e3585 106aa070 ' +
      '19a4c116 1e376c08 2748774c 34b0bcb5 391c0cb3 4ed8aa4a 5b9cca4f 682e6ff3 ' +
      '748f82ee 78a5636f 84c87814 8cc70208 90befffa a4506ceb bef9a3f7 c67178f2',
  ),
);

const H0 = Object.freeze(tabla('6a09e667 bb67ae85 3c6ef372 a54ff53a 510e527f 9b05688c 1f83d9ab 5be0cd19'));

const SIGMA0_A = 2;
const SIGMA0_B = 13;
const SIGMA0_C = 22;
const SIGMA1_A = 6;
const SIGMA1_B = 11;
const SIGMA1_C = 25;
const MINUSCULA0_A = 7;
const MINUSCULA0_B = 18;
const MINUSCULA0_DESPLAZA = 3;
const MINUSCULA1_A = 17;
const MINUSCULA1_B = 19;
const MINUSCULA1_DESPLAZA = 10;

const CODIFICADOR = new TextEncoder();

function rot(x: number, n: number): number {
  return (x >>> n) | (x << (BITS_PALABRA - n));
}

function rellenar(datos: Uint8Array): DataView {
  const bits = datos.length * BITS_POR_BYTE;
  const total = Math.ceil((datos.length + BYTES_LONGITUD + 1) / BYTES_BLOQUE) * BYTES_BLOQUE;
  const m = new Uint8Array(total);
  m.set(datos);
  m[datos.length] = BYTE_DE_RELLENO;
  const dv = new DataView(m.buffer);
  dv.setUint32(total - BYTES_LONGITUD, Math.floor(bits / 2 ** BITS_PALABRA));
  dv.setUint32(total - BYTES_PALABRA, bits >>> 0);
  return dv;
}

function palabra(palabras: Uint32Array, indice: number): number {
  return palabras[indice] as number;
}

function prepararW(w: Uint32Array, dv: DataView, i: number): void {
  for (let t = 0; t < PALABRAS_BLOQUE; t++) {
    w[t] = dv.getUint32(i + t * BYTES_PALABRA);
  }
  for (let t = PALABRAS_BLOQUE; t < VUELTAS; t++) {
    const w15 = palabra(w, t - DISTANCIA_15);
    const w2 = palabra(w, t - DISTANCIA_2);
    const s0 = rot(w15, MINUSCULA0_A) ^ rot(w15, MINUSCULA0_B) ^ (w15 >>> MINUSCULA0_DESPLAZA);
    const s1 = rot(w2, MINUSCULA1_A) ^ rot(w2, MINUSCULA1_B) ^ (w2 >>> MINUSCULA1_DESPLAZA);
    w[t] = (palabra(w, t - PALABRAS_BLOQUE) + s0 + palabra(w, t - DISTANCIA_7) + s1) >>> 0;
  }
}

function comprimir(h: Uint32Array, w: Uint32Array): void {
  let a = palabra(h, POSICION_RESUMEN.a);
  let b = palabra(h, POSICION_RESUMEN.b);
  let c = palabra(h, POSICION_RESUMEN.c);
  let d = palabra(h, POSICION_RESUMEN.d);
  let e = palabra(h, POSICION_RESUMEN.e);
  let f = palabra(h, POSICION_RESUMEN.f);
  let g = palabra(h, POSICION_RESUMEN.g);
  let k = palabra(h, POSICION_RESUMEN.k);
  for (let t = 0; t < VUELTAS; t++) {
    const t1 =
      (k +
        (rot(e, SIGMA1_A) ^ rot(e, SIGMA1_B) ^ rot(e, SIGMA1_C)) +
        ((e & f) ^ (~e & g)) +
        palabra(K, t) +
        palabra(w, t)) >>>
      0;
    const t2 = ((rot(a, SIGMA0_A) ^ rot(a, SIGMA0_B) ^ rot(a, SIGMA0_C)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
    k = g;
    g = f;
    f = e;
    e = (d + t1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) >>> 0;
  }
  h[0] = palabra(h, POSICION_RESUMEN.a) + a;
  h[1] = palabra(h, POSICION_RESUMEN.b) + b;
  h[2] = palabra(h, POSICION_RESUMEN.c) + c;
  h[3] = palabra(h, POSICION_RESUMEN.d) + d;
  h[4] = palabra(h, POSICION_RESUMEN.e) + e;
  h[5] = palabra(h, POSICION_RESUMEN.f) + f;
  h[6] = palabra(h, POSICION_RESUMEN.g) + g;
  h[7] = palabra(h, POSICION_RESUMEN.k) + k;
}

export function sha256Hex(contenido: string | Uint8Array): string {
  const datos = typeof contenido === 'string' ? CODIFICADOR.encode(contenido) : contenido;
  const dv = rellenar(datos);
  const h = new Uint32Array(H0);
  const w = new Uint32Array(VUELTAS);
  for (let i = 0; i < dv.byteLength; i += BYTES_BLOQUE) {
    prepararW(w, dv, i);
    comprimir(h, w);
  }
  return Array.from(h, (x) => x.toString(BASE_HEX).padStart(HEX_POR_PALABRA, '0')).join('');
}

export function huella(contenido: string | Uint8Array): string {
  return sha256Hex(contenido).slice(0, CIFRAS_DE_LA_HUELLA_CORTA);
}
