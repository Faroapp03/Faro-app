// Prohibited Use Policy), ajustada y destilada por Faro con textos de ESCO (© Unión Europea, CC BY 4.0) y de la OIT.

import type { SimilitudesDeConsulta } from './faro-fusion.ts';

const TOP = 50;
const PREFIJO_MINIMO = 5;
const PREFIJO_MAXIMO = 10;
const REDONDEO = 1e5;
const PALABRA = /[a-záéíóúàèòïüñç·'’]+/gi;
const MATRICES = ['ocup_es', 'ocup_ca', 'alt_es'] as const;
type Matriz = (typeof MATRICES)[number];

export const ARCHIVOS_DE_VECTORES = [
  'vocabulario.json',
  'indices.json',
  'palabras.i8',
  'palabras.escala.f32',
  'palabras.peso.f32',
  ...MATRICES.flatMap((m) => [`${m}.i8`, `${m}.escala.f32`]),
] as const;
type ArchivoDeVectores = (typeof ARCHIVOS_DE_VECTORES)[number];

interface Indices {
  readonly dim: number;
  readonly ocupaciones: readonly string[];
  readonly grupos: readonly string[];
  readonly grupo_de_ocupacion: readonly number[];
  readonly destino: Readonly<Record<Matriz, readonly number[]>>;
}

interface Documentos {
  readonly m: Int8Array;
  readonly e: Float32Array;
  readonly destino: Int32Array;
}

export interface VectoresMovil {
  similitudes(texto: string, idioma?: 'es' | 'ca'): SimilitudesDeConsulta;
  readonly dimension: number;
  readonly palabras: number;
}

class VectoresInvalidos extends Error {
  override name = 'VectoresInvalidos';
}

function clave(p: string): string {
  return p
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replaceAll('·', '');
}

function indiceDePalabra(k: string, pos: ReadonlyMap<string, number>, prefijos: ReadonlyMap<string, number>) {
  const exacta = pos.get(k);
  if (exacta !== undefined) {
    return exacta;
  }
  for (let n = Math.min(k.length, PREFIJO_MAXIMO); n >= PREFIJO_MINIMO; n--) {
    const i = prefijos.get(k.slice(0, n));
    if (i !== undefined) {
      return i;
    }
  }
  return undefined;
}

function indicesDeLaConsulta(texto: string, pos: ReadonlyMap<string, number>, prefijos: ReadonlyMap<string, number>) {
  const idx: number[] = [];
  for (const p of texto.toLowerCase().replaceAll('’', "'").match(PALABRA) ?? []) {
    for (const q of p.split("'").filter(Boolean)) {
      const i = indiceDePalabra(clave(q), pos, prefijos);
      if (i !== undefined) {
        idx.push(i);
      }
    }
  }
  return idx;
}

function prefijosDe(vocab: readonly string[]): Map<string, number> {
  const prefijos = new Map<string, number>();
  vocab.forEach((k, i) => {
    for (let n = PREFIJO_MINIMO; n <= Math.min(k.length, PREFIJO_MAXIMO); n++) {
      if (!prefijos.has(k.slice(0, n))) {
        prefijos.set(k.slice(0, n), i);
      }
    }
  });
  return prefijos;
}

interface Tabla {
  readonly vocab: readonly string[];
  readonly indices: Indices;
  readonly w: Int8Array;
  readonly escala: Float32Array;
  readonly peso: Float32Array;
  readonly docs: Readonly<Record<Matriz, Documentos>>;
}

function vectorDeLaConsulta(idx: readonly number[], t: Tabla): Float32Array | null {
  const dim = t.indices.dim;
  if (!idx.length) {
    return null;
  }
  const v = new Float32Array(dim);
  const total = idx.reduce((s, i) => s + (t.peso[i] ?? 0), 0);
  for (const i of idx) {
    const f = ((t.peso[i] ?? 0) / total) * (t.escala[i] ?? 0);
    const base = i * dim;
    for (let j = 0; j < dim; j++) {
      v[j] = (v[j] ?? 0) + f * (t.w[base + j] ?? 0);
    }
  }
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  if (!n) {
    return null;
  }
  return v.map((x) => x / n);
}

function parecidos(v: Float32Array, d: Documentos, dim: number): Float32Array {
  const s = new Float32Array(d.e.length);
  for (let r = 0; r < d.e.length; r++) {
    let acc = 0;
    const base = r * dim;
    for (let j = 0; j < dim; j++) {
      acc += (v[j] ?? 0) * (d.m[base + j] ?? 0);
    }
    s[r] = acc * (d.e[r] ?? 0);
  }
  return s;
}

function mejores(valores: Float32Array, nombres: readonly string[]): [string, number][] {
  return Array.from(valores.keys())
    .sort((a, b) => (valores[b] ?? 0) - (valores[a] ?? 0))
    .slice(0, TOP)
    .map((i) => [nombres[i] ?? '', Math.round((valores[i] ?? 0) * REDONDEO) / REDONDEO]);
}

function crear(t: Tabla): VectoresMovil {
  const pos = new Map(t.vocab.map((k, i) => [k, i]));
  const prefijos = prefijosDe(t.vocab);
  const { dim, ocupaciones, grupos } = t.indices;
  const grupoDe = Int32Array.from(t.indices.grupo_de_ocupacion);
  return {
    dimension: dim,
    palabras: t.vocab.length,
    similitudes(texto) {
      const v = vectorDeLaConsulta(indicesDeLaConsulta(String(texto), pos, prefijos), t);
      if (!v) {
        return { ocupaciones: [], grupos: [] };
      }
      const so = new Float32Array(ocupaciones.length).fill(-1);
      for (const m of MATRICES) {
        const d = t.docs[m];
        parecidos(v, d, dim).forEach((s, r) => {
          const o = d.destino[r] ?? 0;
          so[o] = Math.max(so[o] ?? -1, s);
        });
      }
      const sg = new Float32Array(grupos.length).fill(-1);
      so.forEach((s, o) => {
        const g = grupoDe[o] ?? 0;
        sg[g] = Math.max(sg[g] ?? -1, s);
      });
      return { ocupaciones: mejores(so, ocupaciones), grupos: mejores(sg, grupos) };
    },
  };
}

type HuellasDeVectores = Readonly<Record<ArchivoDeVectores, string>>;

const BASE_HEXADECIMAL = 16;
const CIFRAS_POR_BYTE = 2;

async function sha256(bytes: Uint8Array): Promise<string> {
  const copia = new Uint8Array(bytes);
  const resumen = new Uint8Array(await crypto.subtle.digest('SHA-256', copia));
  return Array.from(resumen, (b) => b.toString(BASE_HEXADECIMAL).padStart(CIFRAS_POR_BYTE, '0')).join('');
}

function alineado(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function comprobarIndices(x: unknown): Indices {
  const i = x as Partial<Indices> | null;
  const destinos = MATRICES.every((m) => Array.isArray(i?.destino?.[m]));
  if (!(i && typeof i.dim === 'number' && Array.isArray(i.ocupaciones) && Array.isArray(i.grupos) && destinos)) {
    throw new VectoresInvalidos('vectores del móvil: indices.json no tiene la forma esperada');
  }
  return i as Indices;
}

export async function cargarVectores(
  leer: (archivo: ArchivoDeVectores) => Promise<Uint8Array>,
  huellas: HuellasDeVectores,
): Promise<VectoresMovil> {
  const bytes = new Map<ArchivoDeVectores, Uint8Array>();
  await Promise.all(
    ARCHIVOS_DE_VECTORES.map(async (archivo) => {
      const b = await leer(archivo);
      if ((await sha256(b)) !== huellas[archivo]) {
        throw new VectoresInvalidos(`vectores del móvil: ${archivo} no coincide con su huella`);
      }
      bytes.set(archivo, b);
    }),
  );
  const de = (archivo: ArchivoDeVectores) => bytes.get(archivo) ?? new Uint8Array();
  const json = (archivo: ArchivoDeVectores): unknown => JSON.parse(new TextDecoder().decode(de(archivo)));
  const indices = comprobarIndices(json('indices.json'));
  const docs = Object.fromEntries(
    MATRICES.map((m) => [
      m,
      {
        m: new Int8Array(alineado(de(`${m}.i8`))),
        e: new Float32Array(alineado(de(`${m}.escala.f32`))),
        destino: Int32Array.from(indices.destino[m]),
      },
    ]),
  ) as Record<Matriz, Documentos>;
  return crear({
    vocab: json('vocabulario.json') as string[],
    indices,
    w: new Int8Array(alineado(de('palabras.i8'))),
    escala: new Float32Array(alineado(de('palabras.escala.f32'))),
    peso: new Float32Array(alineado(de('palabras.peso.f32'))),
    docs,
  });
}

interface ContenedorDeVectores {
  readonly formato: number;
  readonly huellas: HuellasDeVectores;
  readonly archivos: Readonly<Record<string, string>>;
}

function desdeBase64(texto: string): Uint8Array {
  const binario = atob(texto);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  return bytes;
}

export function cargarDesdeContenedor(contenedor: unknown): Promise<VectoresMovil> {
  const c = contenedor as Partial<ContenedorDeVectores> | null;
  if (!(c && c.formato === 1 && c.huellas && c.archivos)) {
    throw new VectoresInvalidos('vectores del móvil: vectores-movil.json no tiene la forma esperada');
  }
  const { archivos, huellas } = c;
  return cargarVectores(async (archivo) => desdeBase64(archivos[archivo] ?? ''), huellas);
}
