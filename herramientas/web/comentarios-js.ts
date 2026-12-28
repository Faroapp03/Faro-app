const PALABRAS_ANTES_DE_EXPRESION = new Set([
  'await',
  'case',
  'delete',
  'do',
  'else',
  'in',
  'new',
  'of',
  'return',
  'throw',
  'typeof',
  'void',
  'yield',
]);
const SIGNOS_ANTES_DE_EXPRESION = new Set([...'(,=:[!&|?{};+-*%~^<>']);
const LLAVES: Readonly<Record<string, number>> = { '{': 1, '}': -1 };
const CODIGO_SIN_MARCAS = /[^/'"`{}]*/y;

interface Trozo {
  fin: number;
  comentario: boolean;
}

function finDeCadena(js: string, inicio: number): number {
  const comilla = js[inicio];
  let posicion = inicio + 1;
  while (posicion < js.length && js[posicion] !== comilla && js[posicion] !== '\n') {
    posicion += js[posicion] === '\\' ? 2 : 1;
  }
  return js[posicion] === comilla ? posicion + 1 : posicion;
}

function finDeSustitucion(js: string, inicio: number): number {
  let abiertas = 1;
  let posicion = inicio;
  let codigo = '';
  while (posicion < js.length) {
    abiertas += LLAVES[js[posicion] ?? ''] ?? 0;
    if (abiertas === 0) {
      return posicion + 1;
    }
    const { fin, comentario } = trozoEn(js, posicion, codigo);
    codigo += comentario ? ' ' : js.slice(posicion, fin);
    posicion = Math.max(fin, posicion + 1);
  }
  return posicion;
}

function finDePlantilla(js: string, inicio: number, alSustituir?: (inicio: number, fin: number) => void): number {
  let posicion = inicio + 1;
  while (posicion < js.length && js[posicion] !== '`') {
    if (js[posicion] === '\\') {
      posicion += 2;
    } else if (js.startsWith('${', posicion)) {
      const inicioSustitucion = posicion + 2;
      posicion = finDeSustitucion(js, inicioSustitucion);
      alSustituir?.(inicioSustitucion, posicion);
    } else {
      posicion += 1;
    }
  }
  return posicion + 1;
}

function finDeExpresion(js: string, inicio: number): number {
  let enClase = false;
  let posicion = inicio + 1;
  while (posicion < js.length && js[posicion] !== '\n') {
    const caracter = js[posicion];
    if (caracter === '/' && !enClase) {
      return posicion + 1;
    }
    if (caracter === '[') {
      enClase = true;
    }
    if (caracter === ']') {
      enClase = false;
    }
    posicion += caracter === '\\' ? 2 : 1;
  }
  return posicion;
}

function empiezaExpresion(codigoPrevio: string): boolean {
  let fin = codigoPrevio.length;
  while (fin > 0 && /\s/.test(codigoPrevio[fin - 1] ?? '')) {
    fin -= 1;
  }
  if (fin === 0 || SIGNOS_ANTES_DE_EXPRESION.has(codigoPrevio[fin - 1] ?? '')) {
    return true;
  }
  let inicio = fin;
  while (inicio > 0 && /[\w$]/.test(codigoPrevio[inicio - 1] ?? '')) {
    inicio -= 1;
  }
  return PALABRAS_ANTES_DE_EXPRESION.has(codigoPrevio.slice(inicio, fin));
}

function finDeComentario(js: string, posicion: number): number | null {
  const marca = js.slice(posicion, posicion + 2);
  if (marca !== '//' && marca !== '/*') {
    return null;
  }
  const cierre = marca === '//' ? '\n' : '*/';
  const donde = js.indexOf(cierre, posicion + 2);
  if (donde === -1) {
    return js.length;
  }
  return marca === '//' ? donde : donde + cierre.length;
}

function trozoEn(js: string, posicion: number, codigoPrevio: string): Trozo {
  const finComentario = finDeComentario(js, posicion);
  if (finComentario !== null) {
    return { fin: finComentario, comentario: true };
  }
  const caracter = js[posicion];
  if (caracter === "'" || caracter === '"') {
    return { fin: finDeCadena(js, posicion), comentario: false };
  }
  if (caracter === '`') {
    return { fin: finDePlantilla(js, posicion), comentario: false };
  }
  if (caracter === '/' && empiezaExpresion(codigoPrevio)) {
    return { fin: finDeExpresion(js, posicion), comentario: false };
  }
  CODIGO_SIN_MARCAS.lastIndex = posicion + 1;
  CODIGO_SIN_MARCAS.test(js);
  return { fin: CODIGO_SIN_MARCAS.lastIndex, comentario: false };
}

export function sinComentariosJs(js: string): string {
  let codigo = '';
  let posicion = 0;
  while (posicion < js.length) {
    const { fin, comentario } = trozoEn(js, posicion, codigo);
    codigo += comentario ? ' ' : js.slice(posicion, fin);
    posicion = Math.max(fin, posicion + 1);
  }
  return codigo;
}

const COLA = 256;

function antesDeEspacios(codigo: string, fin: number): number {
  let inicio = fin;
  while (inicio > 0 && /\s/.test(codigo[inicio - 1] ?? '')) {
    inicio -= 1;
  }
  return inicio;
}

function inicioDePalabra(codigo: string, fin: number): number {
  let inicio = fin;
  while (inicio > 0 && /\w/.test(codigo[inicio - 1] ?? '')) {
    inicio -= 1;
  }
  return inicio;
}

export function finQueDecide(codigo: string): string {
  let fin = antesDeEspacios(codigo, codigo.length);
  if (codigo[fin - 1] === '(') {
    fin = antesDeEspacios(codigo, fin - 1);
  }
  return codigo.slice(Math.max(0, inicioDePalabra(codigo, fin) - 1));
}

export function terminaEnImportacion(codigo: string): boolean {
  const fin = antesDeEspacios(codigo, codigo.length);
  if (codigo[fin - 1] === '(') {
    const antes = antesDeEspacios(codigo, fin - 1);
    return codigo.slice(inicioDePalabra(codigo, antes), antes) === 'import';
  }
  const palabra = codigo.slice(inicioDePalabra(codigo, fin), fin);
  return palabra === 'import' || palabra === 'from';
}

export function importacionesJs(js: string): string[] {
  const importadas: string[] = [];
  let codigo = '';
  let cola = '';
  let limite = COLA;
  let posicion = 0;
  while (posicion < js.length) {
    const { fin, comentario } = trozoEn(js, posicion, codigo);
    const comilla = js[posicion];
    if ((comilla === "'" || comilla === '"') && terminaEnImportacion(cola)) {
      importadas.push(js.slice(posicion + 1, fin - 1));
    }
    if (comilla === '`') {
      finDePlantilla(js, posicion, (inicio, cierre) =>
        importadas.push(...importacionesJs(js.slice(inicio, cierre - 1))),
      );
    }
    const pieza = comentario ? ' ' : js.slice(posicion, fin);
    codigo += pieza;
    cola += pieza;
    if (cola.length > limite) {
      cola = finQueDecide(cola);
      limite = Math.max(COLA, 2 * cola.length);
    }
    posicion = Math.max(fin, posicion + 1);
  }
  return importadas;
}
