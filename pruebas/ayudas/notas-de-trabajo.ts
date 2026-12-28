import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';

const NOMBRES = ['TO' + 'DO', 'FIX' + 'ME', 'X' + 'XX', 'HA' + 'CK'].join('|');
const MARCADORES = new RegExp(`^(?:\\s|/|\\*|#|<!--|-)*(?:${NOMBRES})\\b|\\b(?:${NOMBRES})\\s*[:(]`, 'u');
const PENDIENTE = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${'Pendiente'}|${'PENDIENTE'}):`, 'u');
const REVISION = new RegExp(
  [
    `(?<![\\p{L}])${'Pendiente'} de \\p{L}`,
    `${'pendiente'} de (?:revisi[oó]n|revisar|verificar|verificaci[oó]n|cotejar|cotejo)`,
    `[Pp]or ${'verificar'}`,
    `\\(de ${'memoria'}\\b`,
    `citas? de ${'memoria'}`,
    `revisión humana ${'pendiente'}`,
  ].join('|'),
  'u',
);

const HORA = String.raw`\d{1,2}[:.]\d{2}`;
const DIA = String.raw`(?<![\d/])\d{1,2}/\d{1,2}`;
const FECHA_DE_TRABAJO = new RegExp(
  [
    `\\b(?:hasta|hacia) las ${HORA} del ${DIA}`,
    `${DIA}(?:/\\d{2,4})? (?:hacia|hasta) las ${HORA}`,
    `\\bel ${DIA}/\\d{4} a las ${HORA}`,
  ].join('|'),
  'u',
);

const TEXTOS_DE_INTERFAZ = new RegExp(`[Pp]${'endiente'} de (?:confirmaci[oó]n|confirmar|activaci[oó]n|activar)`, 'gu');

const REGLAS_DE_TEXTO = [MARCADORES, PENDIENTE, REVISION] as const;
const REGLAS_DE_COMENTARIO = [...REGLAS_DE_TEXTO, FECHA_DE_TRABAJO] as const;

const CODIGO_JS = new Set(['.ts', '.js', '.mjs', '.cjs']);
const LEIBLES = new Set([...CODIGO_JS, '.py', '.md', '.txt', '.html', '.json', '.yml', '.yaml', '.toml']);

export const CARPETAS_AJENAS: Readonly<Record<string, string>> = Object.freeze({
  '.git': 'historial local',
  '.venv': 'dependencias de Python',
  node_modules: 'dependencias de Node',
  '.ruff_cache': 'caché de Ruff',
  __pycache__: 'caché de Python',
});

export const RUTAS_AJENAS: Readonly<Record<string, string>> = Object.freeze({
  var: 'estado local de la instalación',
  dist: 'construcción',
  datos: 'datos publicados, con textos de las fuentes',
  'web/datos': 'datos publicados, con textos de las fuentes',
  'web/terceros': 'código de terceros',
  'web/motor': 'copia generada de los motores',
  'web/paquete': 'paquete de datos generado',
  'web/firmas': 'manifiesto de huellas generado',
  'pruebas/fixtures': 'instantáneas y muestras con textos ajenos',
  'pruebas/testigos': 'instantáneas públicas con textos ajenos',
  'pruebas/datos': 'bancos de evaluación con textos ajenos',
  'package-lock.json': 'árbol de dependencias generado',
});

export interface NotaDeTrabajo {
  readonly archivo: string;
  readonly linea: number;
  readonly texto: string;
}

interface Tramo {
  readonly inicio: number;
  readonly fin: number;
}

type ClaseDeTramo = 'comentario' | 'cadena' | 'texto';

interface TramoLeido extends Tramo {
  readonly clase: ClaseDeTramo;
}

interface LecturaJs {
  readonly texto: string;
  i: number;
  enPlantilla: boolean;
  readonly plantillas: number[];
  readonly tramos: Tramo[];
  readonly cadenas: Tramo[];
  inicioPlantilla: number;
}

const ESCAPE = 2;
const LARGO_DE_TRIPLE = 3;

const ANTES_DE_REGEX = new Set([
  'return',
  'typeof',
  'case',
  'do',
  'else',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'throw',
]);
const SIGNOS_ANTES_DE_REGEX = new Set([...'(,=:[!&|?{};+-*%<>~^']);

function abreRegex(texto: string, posicion: number): boolean {
  const antes = texto.slice(0, posicion).trimEnd();
  if (!antes) {
    return true;
  }
  if (SIGNOS_ANTES_DE_REGEX.has(antes.at(-1) as string)) {
    return true;
  }
  const palabra = /[\p{L}\p{N}_$]+$/u.exec(antes)?.[0];
  return palabra !== undefined && ANTES_DE_REGEX.has(palabra);
}

function finDeCadena(texto: string, i: number): number {
  const comilla = texto[i];
  let j = i + 1;
  while (j < texto.length && texto[j] !== comilla && texto[j] !== '\n') {
    j += texto[j] === '\\' ? ESCAPE : 1;
  }
  return j + 1;
}

function finDeRegex(texto: string, i: number): number {
  let j = i + 1;
  let enClase = false;
  while (j < texto.length && texto[j] !== '\n') {
    const c = texto[j];
    if (c === '\\') {
      j += ESCAPE;
      continue;
    }
    if (c === '/' && !enClase) {
      return j + 1;
    }
    enClase = c === '[' || (enClase && c !== ']');
    j++;
  }
  return j;
}

function leerComentario(l: LecturaJs, deLinea: boolean): void {
  const cierre = deLinea ? '\n' : '*/';
  const posicion = l.texto.indexOf(cierre, l.i + ESCAPE);
  const fin = posicion === -1 ? l.texto.length : posicion + (deLinea ? 0 : cierre.length);
  l.tramos.push({ inicio: l.i, fin });
  l.i = fin;
}

function leerBarra(l: LecturaJs): void {
  const siguiente = l.texto[l.i + 1];
  if (siguiente === '/' || siguiente === '*') {
    leerComentario(l, siguiente === '/');
  } else {
    l.i = abreRegex(l.texto, l.i) ? finDeRegex(l.texto, l.i) : l.i + 1;
  }
}

function leerLlave(l: LecturaJs, abre: boolean): void {
  l.i++;
  l.inicioPlantilla = l.i;
  const ultima = l.plantillas.length - 1;
  if (ultima < 0) {
    return;
  }
  if (abre) {
    l.plantillas[ultima] = (l.plantillas[ultima] as number) + 1;
  } else if (l.plantillas[ultima] === 0) {
    l.plantillas.pop();
    l.enPlantilla = true;
  } else {
    l.plantillas[ultima] = (l.plantillas[ultima] as number) - 1;
  }
}

function pasoEnPlantilla(l: LecturaJs): void {
  const c = l.texto[l.i];
  if (c === '\\') {
    l.i += ESCAPE;
  } else if (c === '`') {
    l.cadenas.push({ inicio: l.inicioPlantilla, fin: l.i });
    l.enPlantilla = false;
    l.i++;
  } else if (c === '$' && l.texto[l.i + 1] === '{') {
    l.cadenas.push({ inicio: l.inicioPlantilla, fin: l.i });
    l.plantillas.push(0);
    l.enPlantilla = false;
    l.i += ESCAPE;
  } else {
    l.i++;
  }
}

function leerCadena(l: LecturaJs): void {
  const fin = finDeCadena(l.texto, l.i);
  l.cadenas.push({ inicio: l.i + 1, fin: fin - 1 });
  l.i = fin;
}

const PASOS_JS: Readonly<Record<string, (l: LecturaJs) => void>> = {
  '/': leerBarra,
  '"': leerCadena,
  "'": leerCadena,
  '`': (l) => {
    l.enPlantilla = true;
    l.i++;
    l.inicioPlantilla = l.i;
  },
  '{': (l) => leerLlave(l, true),
  '}': (l) => leerLlave(l, false),
};

function leerJs(texto: string): LecturaJs {
  const l: LecturaJs = { texto, i: 0, enPlantilla: false, plantillas: [], tramos: [], cadenas: [], inicioPlantilla: 0 };
  while (l.i < texto.length) {
    if (l.enPlantilla) {
      pasoEnPlantilla(l);
      continue;
    }
    const paso = PASOS_JS[texto[l.i] as string];
    if (paso) {
      paso(l);
    } else {
      l.i++;
    }
  }
  return l;
}

function finDeCadenaPython(texto: string, i: number): { fin: number; triple: boolean } {
  const comilla = texto[i] as string;
  const triple = texto.startsWith(comilla.repeat(LARGO_DE_TRIPLE), i);
  const cierre = triple ? comilla.repeat(LARGO_DE_TRIPLE) : comilla;
  let j = i + cierre.length;
  while (j < texto.length && !texto.startsWith(cierre, j) && (triple || texto[j] !== '\n')) {
    j += texto[j] === '\\' ? ESCAPE : 1;
  }
  return { fin: Math.min(j + cierre.length, texto.length), triple };
}

function comentarioPython(texto: string, i: number): Tramo {
  const salto = texto.indexOf('\n', i);
  return { inicio: i, fin: salto === -1 ? texto.length : salto };
}

function comentariosPython(texto: string): Tramo[] {
  const tramos: Tramo[] = [];
  let i = 0;
  while (i < texto.length) {
    const c = texto[i];
    if (c === '#') {
      const tramo = comentarioPython(texto, i);
      tramos.push(tramo);
      i = tramo.fin;
    } else if (c === '"' || c === "'") {
      const { fin, triple } = finDeCadenaPython(texto, i);
      if (triple) {
        tramos.push({ inicio: i, fin });
      }
      i = fin;
    } else {
      i++;
    }
  }
  return tramos;
}

function esDePruebas(ruta: string): boolean {
  return ruta.split('/').includes('pruebas');
}

const conClase =
  (clase: ClaseDeTramo) =>
  (tramo: Tramo): TramoLeido => ({ ...tramo, clase });

function tramosDe(ruta: string, texto: string): TramoLeido[] {
  const extension = extname(ruta);
  if (CODIGO_JS.has(extension)) {
    const lectura = leerJs(texto);
    const cadenas = esDePruebas(ruta) ? [] : lectura.cadenas.map(conClase('cadena'));
    return [...lectura.tramos.map(conClase('comentario')), ...cadenas];
  }
  if (extension === '.py') {
    return comentariosPython(texto).map(conClase('comentario'));
  }
  return [{ inicio: 0, fin: texto.length, clase: 'texto' }];
}

function esNota(linea: string, clase: ClaseDeTramo): boolean {
  if (clase === 'comentario') {
    return REGLAS_DE_COMENTARIO.some((regla) => regla.test(linea));
  }
  const sinInterfaz = clase === 'cadena' ? linea.replace(TEXTOS_DE_INTERFAZ, '') : linea;
  return REGLAS_DE_TEXTO.some((regla) => regla.test(sinInterfaz));
}

function lineaDe(saltos: readonly number[], posicion: number): number {
  let bajo = 0;
  let alto = saltos.length;
  while (bajo < alto) {
    const medio = (bajo + alto) >>> 1;
    if ((saltos[medio] as number) < posicion) {
      bajo = medio + 1;
    } else {
      alto = medio;
    }
  }
  return bajo + 1;
}

export function notasDelTexto(archivo: string, texto: string): NotaDeTrabajo[] {
  const notas: NotaDeTrabajo[] = [];
  const saltos = [...texto.matchAll(/\n/gu)].map((salto) => salto.index);
  const tramos = tramosDe(archivo, texto).sort((a, b) => a.inicio - b.inicio);
  for (const { inicio, fin, clase } of tramos) {
    const lineaInicial = lineaDe(saltos, inicio);
    texto
      .slice(inicio, fin)
      .split('\n')
      .forEach((linea, desplazamiento) => {
        if (esNota(linea, clase)) {
          notas.push({ archivo, linea: lineaInicial + desplazamiento, texto: linea.trim() });
        }
      });
  }
  return notas;
}

function visitar(raiz: string, carpeta: string, archivos: string[]): void {
  for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, entrada.name);
    const relativa = relative(raiz, ruta).split(sep).join('/');
    if (entrada.name in CARPETAS_AJENAS || relativa in RUTAS_AJENAS) {
      continue;
    }
    if (entrada.isDirectory()) {
      visitar(raiz, ruta, archivos);
    } else if (entrada.isFile() && LEIBLES.has(extname(entrada.name))) {
      archivos.push(relativa);
    }
  }
}

export function archivosDelProducto(raiz: string): string[] {
  const archivos: string[] = [];
  visitar(raiz, raiz, archivos);
  return archivos.sort();
}

export function notasDeTrabajo(raiz: string): NotaDeTrabajo[] {
  return archivosDelProducto(raiz).flatMap((archivo) =>
    notasDelTexto(archivo, readFileSync(join(raiz, archivo), 'utf8')),
  );
}
