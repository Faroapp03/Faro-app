export interface TareaTexto {
  id: string;
  indice: number;
  palabras: string[];
  es: string;
  ca: string;
}

const TAREAS_POR_GRUPO = 4;
const MAX_PARECIDO_ENTRE_ELEGIDAS = 0.5;
const PESO_DEL_ORDEN = 0.15;
export const MIN_PARECIDO_VECINO = 0.35;
const MAX_VECINOS = 25;
const DECIMALES = 100;

type Vector = Map<string, number>;
const vectores = new WeakMap<TareaTexto, Vector>();
let idf = new Map<string, number>();

function prepararIdf(porGrupo: ReadonlyMap<string, TareaTexto[]>): Map<string, number> {
  const df = new Map<string, number>();
  let n = 0;
  for (const tareas of porGrupo.values()) {
    for (const t of tareas) {
      n++;
      for (const p of new Set(t.palabras)) {
        df.set(p, (df.get(p) ?? 0) + 1);
      }
    }
  }
  return new Map([...df].map(([p, d]) => [p, Math.log(n / d)]));
}

function vectorDe(t: TareaTexto): Vector {
  let v = vectores.get(t);
  if (!v) {
    const crudo = new Map<string, number>();
    for (const p of t.palabras) {
      crudo.set(p, (crudo.get(p) ?? 0) + (idf.get(p) ?? 0));
    }
    const norma = Math.sqrt([...crudo.values()].reduce((s, x) => s + x * x, 0)) || 1;
    v = new Map([...crudo].map(([p, x]) => [p, x / norma]));
    vectores.set(t, v);
  }
  return v;
}

export function parecido(a: TareaTexto, b: TareaTexto): number {
  if (idf.size === 0) {
    throw new Error('similitud: falta el IDF; llama antes a tareasRepresentativas()');
  }
  const va = vectorDe(a);
  const vb = vectorDe(b);
  let s = 0;
  for (const [p, x] of va) {
    s += x * (vb.get(p) ?? 0);
  }
  return s;
}

function distintiva(t: TareaTexto, rarezaGrupo: ReadonlyMap<string, number>): number {
  const palabras = [...new Set(t.palabras)];
  if (!palabras.length) {
    return 0;
  }
  const media = palabras.reduce((s, p) => s + (rarezaGrupo.get(p) ?? 0), 0) / palabras.length;
  return media / (1 + PESO_DEL_ORDEN * (t.indice - 1));
}

function rarezaEntreGrupos(porGrupo: ReadonlyMap<string, TareaTexto[]>): Map<string, number> {
  const gdf = new Map<string, number>();
  for (const tareas of porGrupo.values()) {
    for (const p of new Set(tareas.flatMap((t) => t.palabras))) {
      gdf.set(p, (gdf.get(p) ?? 0) + 1);
    }
  }
  return new Map([...gdf].map(([p, d]) => [p, Math.log(porGrupo.size / d)]));
}

export function tareasRepresentativas(porGrupo: ReadonlyMap<string, TareaTexto[]>): Map<string, TareaTexto[]> {
  idf = prepararIdf(porGrupo);
  const rareza = rarezaEntreGrupos(porGrupo);
  const salida = new Map<string, TareaTexto[]>();
  for (const [g, tareas] of porGrupo) {
    const orden = [...tareas].sort((a, b) => a.indice - b.indice || distintiva(b, rareza) - distintiva(a, rareza));
    const elegidas: TareaTexto[] = [];
    for (const t of orden) {
      if (elegidas.length < TAREAS_POR_GRUPO && elegidas.every((e) => parecido(e, t) < MAX_PARECIDO_ENTRE_ELEGIDAS)) {
        elegidas.push(t);
      }
    }
    salida.set(g, elegidas);
  }
  return salida;
}

export function vecinosDeTarea(
  tarea: TareaTexto,
  grupo: string,
  porGrupo: ReadonlyMap<string, TareaTexto[]>,
): [string, number][] {
  const vecinos: [string, number][] = [];
  for (const [g, tareas] of porGrupo) {
    if (g === grupo) {
      continue;
    }
    const max = Math.max(...tareas.map((t) => parecido(tarea, t)));
    if (max >= MIN_PARECIDO_VECINO) {
      vecinos.push([g, Math.round(max * DECIMALES) / DECIMALES]);
    }
  }
  return vecinos.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, MAX_VECINOS);
}
