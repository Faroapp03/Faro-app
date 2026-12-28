//   anchas (m, w, M, W, @, %, æ, œ, ©, «, », ¼, ½, ¾ y el latín extendido A) y las de los intervalos de más allá del

import type { InformeBreve, TareaBreve } from '../../dominio/tipos-informe-breve.ts';

interface ClaseDeCaracteres {
  readonly avance: number;
  readonly negrita: number;
  readonly caracteres: ReadonlySet<string>;
}

const ESPACIO: ClaseDeCaracteres = { avance: 0.26, negrita: 1, caracteres: new Set(' ') };
const ESTRECHAS: ClaseDeCaracteres = { avance: 0.26, negrita: 1.16, caracteres: new Set("iljíìIÍÌ.,;:!¡|'‘’·") };
const MEDIAS: ClaseDeCaracteres = { avance: 0.47, negrita: 1.12, caracteres: new Set('ftrîïÎÏ()[]{}/\\-"“”') };
const REDONDAS: ClaseDeCaracteres = {
  avance: 0.62,
  negrita: 1.08,
  caracteres: new Set('acehknosuvxyzáàäâéèëêóòöôúùüûñç'),
};
const ANCHAS: ClaseDeCaracteres = { avance: 1.05, negrita: 1.08, caracteres: new Set('mwMW@%æÆœŒ—©«»¼½¾') };
const CLASES = [ESPACIO, ESTRECHAS, MEDIAS, REDONDAS, ANCHAS];
const NEGRITA_DE_LOS_DEMAS = 1.08;

function cotasPorCaracter(grupos: readonly { caracteres: string; avance: number }[]): ReadonlyMap<string, number> {
  const cotas = new Map<string, number>();
  for (const { caracteres, avance } of grupos) {
    for (const caracter of caracteres) {
      cotas.set(caracter, avance);
    }
  }
  return cotas;
}

const COTAS_NORMALES = cotasPorCaracter([
  { caracteres: '-', avance: 0.49 },
  { caracteres: '@œ', avance: 1.06 },
  { caracteres: 'hnouyñòóôöùúûü', avance: 0.66 },
  { caracteres: '‱', avance: 1.74 },
]);
const COTAS_NEGRITAS = cotasPorCaracter([
  { caracteres: "!',.:;¡‘’", avance: 0.33 },
  { caracteres: '‱', avance: 1.89 },
  { caracteres: 'Ⅷ', avance: 1.68 },
]);

export interface IntervaloMedible {
  readonly desde: number;
  readonly hasta: number;
  readonly avance: number;
}

export const INTERVALOS_MEDIBLES: readonly IntervaloMedible[] = [
  { desde: 0x20, hasta: 0xff, avance: 0.67 },
  { desde: 0x100, hasta: 0x17f, avance: 1.05 },
  { desde: 0x180, hasta: 0x24f, avance: 1.5 },
  { desde: 0x1680, hasta: 0x1680, avance: 1.5 },
  { desde: 0x2000, hasta: 0x206f, avance: 1.5 },
  { desde: 0x20a0, hasta: 0x20bf, avance: 1.5 },
  { desde: 0x2150, hasta: 0x218f, avance: 1.5 },
  { desde: 0x2190, hasta: 0x21ff, avance: 1.5 },
  { desde: 0x3000, hasta: 0x3000, avance: 1.5 },
];

const SIN_CAJA = /^[\p{Cc}\p{Zl}\p{Zp}\p{Cn}]$/u;

function intervaloDe(caracter: string): IntervaloMedible | undefined {
  const codigo = caracter.codePointAt(0) ?? 0;
  return INTERVALOS_MEDIBLES.find(({ desde, hasta }) => codigo >= desde && codigo <= hasta);
}

export function esMedible(caracter: string): boolean {
  return intervaloDe(caracter) !== undefined && !SIN_CAJA.test(caracter);
}

export function avanceDelCaracter(caracter: string, negrita = false): number {
  const cota = (negrita ? COTAS_NEGRITAS : COTAS_NORMALES).get(caracter);
  if (cota !== undefined) {
    return cota;
  }
  const clase = CLASES.find((candidata) => candidata.caracteres.has(caracter));
  if (clase) {
    return clase.avance * (negrita ? clase.negrita : 1);
  }
  const intervalo = intervaloDe(caracter);
  if (!intervalo) {
    throw new RangeError(`El carácter «${caracter}» no es medible`);
  }
  return intervalo.avance * (negrita ? NEGRITA_DE_LOS_DEMAS : 1);
}

const SEPARADORES = /[ \t\n\r]+/u;

export function textoMedible(texto: string): boolean {
  return [...texto].every((caracter) => esMedible(caracter) || SEPARADORES.test(caracter));
}

function anchoDe(palabra: string, negrita: boolean): number {
  let ancho = 0;
  for (const caracter of palabra) {
    ancho += avanceDelCaracter(caracter, negrita);
  }
  return ancho;
}

interface Lineas {
  lineas: number;
  ultima: number;
}

function partirPalabra(palabra: string, columna: number, negrita: boolean): Lineas {
  let lineas = 1;
  let ultima = 0;
  for (const caracter of palabra) {
    const ancho = avanceDelCaracter(caracter, negrita);
    if (ultima + ancho > columna) {
      lineas += 1;
      ultima = 0;
    }
    ultima += ancho;
  }
  return { lineas, ultima };
}

export function lineasDelTexto(texto: string, columna: number, negrita = false): Lineas {
  if (!textoMedible(texto)) {
    return { lineas: Number.POSITIVE_INFINITY, ultima: 0 };
  }
  return texto
    .split(SEPARADORES)
    .filter(Boolean)
    .reduce((hasta, palabra) => conLaPalabra(hasta, palabra, columna, negrita), { lineas: 1, ultima: 0 });
}

function conLaPalabra({ lineas, ultima }: Lineas, palabra: string, columna: number, negrita: boolean): Lineas {
  const ancho = anchoDe(palabra, negrita);
  const empezada = ultima > 0;
  const delante = empezada ? avanceDelCaracter(' ', negrita) : 0;
  if (ultima + delante + ancho <= columna) {
    return { lineas, ultima: ultima + delante + ancho };
  }
  if (ancho <= columna) {
    return { lineas: lineas + (empezada ? 1 : 0), ultima: ancho };
  }
  const partida = partirPalabra(palabra, columna, negrita);
  return { lineas: lineas + partida.lineas - (empezada ? 0 : 1), ultima: partida.ultima };
}

const PAPEL = Object.freeze({
  altoUtil: 136.66,
  columnaDeLaTarea: 36.5,
  letraDeLaTarea: 1.55,
  interlineadoDeLaTarea: 1.2,
  filaMinima: 2.45,
  extraDeLasMarcas: 0.6,
  huecoEntreFilas: 0.55,
  anchoDeLasMarcas: 13,
  lineaDePapel: 5.12,
  lineaDeLasMenos: 9.24,
  restoDeLaHoja: 99.1,
  anchoDeLaCabecera: 93,
  huecoDeLaCabecera: 4,
  rotulosDeLaOcupacion: 10,
  tituloDeLaHoja: { es: 30.7, ca: 34.1 },
  letraDeLaOcupacion: 1.42,
  lineaDeLosTextos: 2.13,
  columnaDelPie: 58,
  loQueNoHace: 13.3,
  menosSinNombres: 9.4,
  columnaDeLasMenos: 45,
  interlineadoDeLasMenos: 1.4,
});

function altoDeLaFila(tarea: TareaBreve): number {
  const columna = PAPEL.columnaDeLaTarea / PAPEL.letraDeLaTarea;
  const { lineas, ultima } = lineasDelTexto(tarea.nombre, columna);
  const conMarcas = tarea.origen === 'faro' || tarea.incierta;
  const marcas = conMarcas && ultima + ESPACIO.avance + PAPEL.anchoDeLasMarcas > columna ? 1 : 0;
  const linea = PAPEL.letraDeLaTarea * PAPEL.interlineadoDeLaTarea;
  return Math.max(PAPEL.filaMinima, (lineas + marcas) * linea + (conMarcas ? PAPEL.extraDeLasMarcas : 0));
}

function altoDeLoTuyo(impresas: readonly TareaBreve[], total: number): number {
  if (!total) {
    return PAPEL.loQueNoHace;
  }
  const columna = PAPEL.columnaDeLasMenos / PAPEL.letraDeLaTarea;
  const linea = PAPEL.letraDeLaTarea * PAPEL.interlineadoDeLasMenos;
  const nombres = impresas.map((tarea) => lineasDelTexto(tarea.nombre, columna, true).lineas * linea);
  const faltan = impresas.length < total ? PAPEL.lineaDeLasMenos : 0;
  const menos =
    PAPEL.menosSinNombres +
    nombres.reduce((suma, alto) => suma + alto, 0) +
    Math.max(0, nombres.length - 1) * PAPEL.huecoEntreFilas +
    faltan;
  return Math.max(PAPEL.loQueNoHace, menos);
}

export interface TextosDeLaHoja {
  idioma: 'es' | 'ca';
  ocupacion: string;
  pie: string;
}

function restoDeLaHoja({ idioma, ocupacion, pie }: TextosDeLaHoja): number {
  const columnaDelTitulo = PAPEL.anchoDeLaCabecera - PAPEL.huecoDeLaCabecera - PAPEL.tituloDeLaHoja[idioma];
  const columna = (columnaDelTitulo - PAPEL.rotulosDeLaOcupacion) / PAPEL.letraDeLaOcupacion;
  const lineasDeLaCabecera = lineasDelTexto(ocupacion, columna, true).lineas;
  const lineasDelPie = lineasDelTexto(pie, PAPEL.columnaDelPie).lineas;
  return PAPEL.restoDeLaHoja + (lineasDeLaCabecera + lineasDelPie - 2) * PAPEL.lineaDeLosTextos;
}

function indicesMedibles(tareas: readonly TareaBreve[]): number[] {
  return tareas.flatMap((tarea, i) => (textoMedible(tarea.nombre) ? [i] : []));
}

function marcas(total: number, impresas: readonly number[]): boolean[] {
  return Array.from({ length: total }, (_, i) => impresas.includes(i));
}

function menosQueCaben(breve: InformeBreve, resto: number): number[] {
  const libre = PAPEL.altoUtil - resto - PAPEL.lineaDePapel;
  const menos = breve.menosExpuestas;
  let caben = indicesMedibles(menos);
  while (
    caben.length > 0 &&
    altoDeLoTuyo(
      caben.map((i) => menos[i] as TareaBreve),
      menos.length,
    ) > libre
  ) {
    caben = caben.slice(0, -1);
  }
  return caben;
}

function filasQueCaben(breve: InformeBreve, libre: number): number[] {
  const medibles = indicesMedibles(breve.tareas);
  const altos = medibles.map((i) => altoDeLaFila(breve.tareas[i] as TareaBreve));
  const ocupado = (cuantas: number) =>
    altos.slice(0, cuantas).reduce((suma, alto) => suma + alto, 0) + Math.max(0, cuantas - 1) * PAPEL.huecoEntreFilas;
  if (medibles.length === breve.tareas.length && ocupado(altos.length) <= libre) {
    return medibles;
  }
  let caben = 0;
  while (caben < altos.length && ocupado(caben + 1) <= libre - PAPEL.lineaDePapel) {
    caben += 1;
  }
  return medibles.slice(0, caben);
}

export interface RepartoEnPapel {
  tareas: readonly boolean[];
  menos: readonly boolean[];
}

function presupuesto(breve: InformeBreve, textos: TextosDeLaHoja): { menos: number[]; libre: number } {
  const resto = restoDeLaHoja(textos);
  const menos = menosQueCaben(breve, resto);
  const impresas = menos.map((i) => breve.menosExpuestas[i] as TareaBreve);
  return { menos, libre: PAPEL.altoUtil - resto - altoDeLoTuyo(impresas, breve.menosExpuestas.length) };
}

export function huecoParaLasFilas(breve: InformeBreve, textos: TextosDeLaHoja): number {
  return presupuesto(breve, textos).libre - PAPEL.lineaDePapel;
}

export function repartoEnPapel(breve: InformeBreve, textos: TextosDeLaHoja): RepartoEnPapel {
  const { menos, libre } = presupuesto(breve, textos);
  return {
    tareas: marcas(breve.tareas.length, filasQueCaben(breve, libre)),
    menos: marcas(breve.menosExpuestas.length, menos),
  };
}
