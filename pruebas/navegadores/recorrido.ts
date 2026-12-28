import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import type { Page } from 'playwright-core';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { IDENTIDAD_WEB } from '../../src/comun/identidad-web.ts';
import { TEXTOS_INSTALACION as INSTALACION_CA } from '../../web/idiomas/ca/instalacion.js';
import { TEXTOS_INSTALACION as INSTALACION_ES } from '../../web/idiomas/es/instalacion.js';
import { apartadoCensalDelEjemplo } from './apartado-censal.ts';
import { huella } from './artefacto.ts';
import type { Fixture } from './fixture.ts';
import { estabilizar } from './observacion.ts';

const TEXTOS_INSTALACION = { es: INSTALACION_ES, ca: INSTALACION_CA };

const PLAZO_PAQUETE_MS = 90_000;
const PLAZO_INACCESIBILIDAD_MS = 1000;
const CABECERA_PDF = '%PDF-';
export const HOJAS_DEL_INFORME = 2;
const INDICES_TAREAS = [0, 1];
const PASO_TAREAS = '3';
const MAX_RESPUESTAS_OCUPACION = 10;
export type Idioma = 'es' | 'ca';

function pasoEnCurso(pagina: Page): Promise<string | undefined> {
  return pagina.evaluate(() => document.querySelector<HTMLElement>('.rc-cuerpo')?.dataset.paso);
}

const CONTINUAR_PROPUESTA = '.rc-eleccion-acciones > button.rc-boton-principal:not([disabled]):visible';
const CONTINUAR_TARJETA = '.rc-acciones > button.rc-boton-principal[type="submit"]:not([disabled]):visible';
const CONTINUAR_PREGUNTA = '.rc-pregunta-eleccion button[type="submit"]:visible';
const RESPUESTA_RAPIDA = '#sugerencias:not([hidden]) .rc-sugerencia:not([disabled]):visible';
const SIGUIENTE_EN_OCUPACION = [CONTINUAR_PROPUESTA, CONTINUAR_TARJETA, CONTINUAR_PREGUNTA, RESPUESTA_RAPIDA].join(
  ', ',
);
const SOLO_EL_INFORME: Record<Idioma, string> = { es: 'Ahora no, solo el informe', ca: 'Ara no, només l’informe' };
const GRUPO_ESPERADO = '8331';
const ESCO_DEL_GRUPO = /ESCO 8331\.\d+/;

export async function elegirOcupacionEnElChat(pagina: Page, alVerOcupacion?: () => Promise<void>): Promise<void> {
  let elegida = '';
  for (let vuelta = 0; vuelta < MAX_RESPUESTAS_OCUPACION && (await pasoEnCurso(pagina)) !== PASO_TAREAS; vuelta += 1) {
    const siguiente = pagina.locator(SIGUIENTE_EN_OCUPACION).first();
    await pagina
      .locator(`${SIGUIENTE_EN_OCUPACION}, .rc-cuerpo[data-paso="3"]`)
      .first()
      .waitFor({ state: 'visible', timeout: PLAZO_PAQUETE_MS });
    if ((await pasoEnCurso(pagina)) === PASO_TAREAS) {
      break;
    }
    const pregunta = pagina.locator('.rc-pregunta-eleccion:visible');
    if (await pregunta.count()) {
      await pregunta.getByRole('radio').first().check();
      await pregunta.getByRole('button').click();
      continue;
    }
    const deLaPropuesta = await siguiente.evaluate((boton) => boton.closest('.rc-eleccion-bloque') !== null);
    if (deLaPropuesta) {
      await alVerOcupacion?.();
      elegida = await siguiente.evaluate(
        (boton) =>
          boton
            .closest('.rc-eleccion-bloque')
            ?.querySelector('.rc-eleccion-casilla:checked')
            ?.closest('.rc-eleccion-opcion')?.textContent ?? '',
      );
      assert.ok(elegida.includes(GRUPO_ESPERADO), `Ocupación propuesta: ${elegida}`);
      assert.match(elegida, ESCO_DEL_GRUPO, `Ocupación propuesta: ${elegida}`);
    }
    await siguiente.click();
  }
  await pagina.waitForFunction(
    (paso) => document.querySelector<HTMLElement>('.rc-cuerpo')?.dataset.paso === paso,
    PASO_TAREAS,
  );
  assert.ok(elegida, 'Faro ha propuesto una ocupación y se ha elegido en sus tarjetas');
}

export async function informe(pagina: Page, idioma: Idioma): Promise<void> {
  await pagina.locator('#conversacion .rc-mensaje').first().waitFor();
  const aspecto = await pagina.locator('.rc-cuerpo .rc').evaluate((hilo) => getComputedStyle(hilo).backgroundImage);
  assert.match(aspecto, /^radial-gradient\(/);
  const saludo = pagina.locator('#conversacion [data-tipo="saludo"] .rc-texto p').first();
  assert.equal((await saludo.innerText()).trim(), idioma === 'es' ? 'Hola, soy Faro.' : 'Hola, soc Faro.');
  assert.equal(await pagina.locator('.rc-demo-guiada, .rc-demo-bloqueada').count(), 0);
  const pregunta = idioma === 'es' ? '¿A qué te dedicas?' : 'A què et dediques?';
  const campo = pagina.getByRole('textbox', { name: pregunta, exact: true });
  assert.equal(await campo.getAttribute('placeholder'), pregunta);
  assert.ok(await campo.isEditable(), 'La ocupación se escribe libremente');
  await campo.fill(idioma === 'es' ? 'Soy conductor de autobús urbano' : 'Sóc conductor d’autobús urbà');
  await campo.press('Enter');
  await elegirOcupacionEnElChat(pagina);
  const tareas = pagina.locator('#bloques-oficiales input[type=checkbox]');
  await tareas.first().waitFor({ state: 'visible' });
  for (const indice of INDICES_TAREAS) {
    await tareas.nth(indice).check();
  }
  for (const fila of await pagina.locator('[data-tarea]:visible').all()) {
    await fila.locator('input[type=radio][value="mucho"]').check();
  }
  await pagina.locator('#form-tareas [type=submit]').click();
  await pagina.locator(RESPUESTA_RAPIDA).filter({ hasText: SOLO_EL_INFORME[idioma] }).click();
  const leer = pagina.locator('#conversacion .rc-documento a.rc-boton-principal');
  await leer.waitFor({ state: 'visible', timeout: PLAZO_PAQUETE_MS });
  await leer.click();
  await pagina.locator('#informe [data-titulo-pdf]').waitFor({ state: 'visible' });
  await estabilizar(pagina);
}

type ConImpresiones = { impresiones: number };

export async function comprobarHojasImpresas(pagina: Page): Promise<void> {
  const hojas = await pagina.locator('#informe section.hoja').evaluateAll((elementos) =>
    elementos.map((hoja) => {
      const cuerpo = hoja.querySelector('.ib-final > .ib-cuerpo');
      const pie = hoja.querySelector('.ib-final > .hoja-pie');
      return {
        ancho: hoja.clientWidth,
        contenidoAncho: hoja.scrollWidth,
        finDelCuerpo: cuerpo?.getBoundingClientRect().bottom,
        principioDelPie: pie?.getBoundingClientRect().top,
      };
    }),
  );
  assert.equal(hojas.length, HOJAS_DEL_INFORME, 'El informe breve conserva sus dos hojas');
  for (const [indice, hoja] of hojas.entries()) {
    const medidas = `hoja ${indice + 1}: ${JSON.stringify(hoja)}`;
    assert(hoja.contenidoAncho <= hoja.ancho + 1, `La tabla y sus fechas caben en el ancho de la hoja (${medidas})`);
    assert(hoja.finDelCuerpo !== undefined && hoja.principioDelPie !== undefined, medidas);
    assert(hoja.finDelCuerpo <= hoja.principioDelPie + 1, `El pie no tapa el cuerpo ni las fuentes (${medidas})`);
  }
}

export const PIE_DEL_INFORME = '.hoja-pie';

export function comprobarPaginasConCuerpo(
  paginas: readonly string[],
  folio: (indice: number) => string | null,
  pies: readonly string[],
): void {
  const piezasDelPie = [...new Set(pies)].sort((a, b) => b.length - a.length);
  for (const [indice, texto] of compactos(paginas).entries()) {
    const suyo = folio(indice);
    let cuerpo = suyo !== null && texto.startsWith(suyo) ? texto.slice(suyo.length) : texto;
    for (const pieza of piezasDelPie) {
      cuerpo = cuerpo.replaceAll(pieza, '');
    }
    assert(
      cuerpo.length >= CARACTERES_DE_CUERPO,
      `La página ${indice + 1} lleva más que su folio y su pie (${cuerpo.length} caracteres: «${cuerpo}»)`,
    );
  }
}
const CARACTERES_DE_CUERPO = 20;

const TARJETAS_DE_CONTEXTO = ['#contexto-ia', '#indicadores-de-ia'];
const APARTADOS_DE_CONSULTA = '.ib-contexto';
const CONTEXTOS_SOLO_EN_PANTALLA = [APARTADOS_DE_CONSULTA, ...TARJETAS_DE_CONTEXTO];

export const SOLO_EN_PANTALLA = [
  '.ib-cierre',
  '.ib-folio-hoja',
  '.hoja-pie-folio',
  ...CONTEXTOS_SOLO_EN_PANTALLA,
  '.ib-figura-ancha',
];

export async function textoVisible(
  pagina: Page,
  raiz: string,
  fuera: readonly string[] = [],
  dentro: string | null = null,
): Promise<string[]> {
  const trozos = await pagina.locator(raiz).evaluate(
    (documento, [selectores, solo]) => {
      const cerrados = [...documento.querySelectorAll('details:not([open])')] as HTMLDetailsElement[];
      const excluidos = ['.solo-lectores', ...selectores].join(', ');
      for (const desplegable of cerrados) {
        desplegable.open = true;
      }
      const transformar: Record<string, (texto: string) => string> = {
        uppercase: (texto) => texto.toUpperCase(),
        lowercase: (texto) => texto.toLowerCase(),
        capitalize: (texto) => texto.replace(/(^|\s)\p{L}/gu, (inicio) => inicio.toUpperCase()),
      };
      const pintado = (padre: Element | null): padre is Element =>
        padre?.checkVisibility({ visibilityProperty: true }) === true &&
        padre.closest(excluidos) === null &&
        (solo === null || padre.closest(solo) !== null);
      const recorrido = document.createTreeWalker(documento, NodeFilter.SHOW_TEXT);
      const vistos: string[] = [];
      for (let nodo = recorrido.nextNode(); nodo; nodo = recorrido.nextNode()) {
        const padre = nodo.parentElement;
        if (pintado(padre)) {
          const estilo = getComputedStyle(padre).textTransform;
          vistos.push((transformar[estilo] ?? ((texto: string) => texto))(nodo.textContent ?? ''));
        }
      }
      for (const desplegable of cerrados) {
        desplegable.open = false;
      }
      return vistos;
    },
    [fuera, dentro] as const,
  );
  return compactos(trozos).filter(Boolean);
}

function compactos(textos: readonly string[]): string[] {
  return textos.map((texto) => texto.normalize('NFC').replace(/\s+/gu, ''));
}

function apariciones(texto: string, trozo: string): number {
  let veces = 0;
  for (let desde = texto.indexOf(trozo); desde >= 0; desde = texto.indexOf(trozo, desde + trozo.length)) {
    veces += 1;
  }
  return veces;
}

export function faltanEnElPapel(papel: string, trozos: readonly string[]): string[] {
  const enPantalla = new Map<string, number>();
  for (const trozo of trozos) {
    enPantalla.set(trozo, (enPantalla.get(trozo) ?? 0) + 1);
  }
  return [...enPantalla]
    .map(([trozo, veces]) => ({ trozo, veces, impresas: apariciones(papel, trozo) }))
    .filter(({ veces, impresas }) => impresas < veces)
    .map(({ trozo, veces, impresas }) => `${trozo} (${impresas} de ${veces})`);
}

export function papelSinFolio(paginas: readonly string[], folio: (indice: number) => string | null): string {
  return compactos(paginas)
    .map((texto, indice) => {
      const suyo = folio(indice);
      return suyo !== null && texto.startsWith(suyo) ? texto.slice(suyo.length) : texto;
    })
    .join('');
}

export function comprobarPdfDelInforme(paginas: readonly string[], pantalla: readonly string[]): number {
  const total = paginas.length;
  assert.equal(total, HOJAS_DEL_INFORME, `El informe ocupa exactamente ${HOJAS_DEL_INFORME} páginas`);
  for (const [indice, texto] of compactos(paginas).entries()) {
    assert(
      texto.startsWith(`${indice + 1}/${total}`),
      `La página ${indice + 1} empieza por su folio «${indice + 1} / ${total}»`,
    );
  }
  const papel = papelSinFolio(paginas, (indice) => `${indice + 1}/${total}`);
  assert.deepEqual(faltanEnElPapel(papel, pantalla), [], 'Todo el texto que muestra la pantalla está en el PDF');
  return total;
}

interface ObjetoPdf {
  diccionario: string;
  flujo: Buffer | null;
}

const HEXADECIMAL = 16;
const OCTAL = 8;
const VALORES_DE_UN_BYTE = 256;
const CIFRAS_UTF16 = 4;
const CIFRAS_OCTALES = 3;

function objetosDelPdf(bytes: Buffer): Map<number, ObjetoPdf> {
  const latin = bytes.toString('latin1');
  const objetos = new Map<number, ObjetoPdf>();
  const cabecera = /(\d+) 0 obj\b/gu;
  for (let encontrado = cabecera.exec(latin); encontrado; encontrado = cabecera.exec(latin)) {
    const inicio = encontrado.index + encontrado[0].length;
    const fin = latin.indexOf('endobj', inicio);
    const cuerpo = latin.slice(inicio, fin);
    const marca = cuerpo.indexOf('stream');
    let flujo: Buffer | null = null;
    if (marca >= 0) {
      let desde = inicio + marca + 'stream'.length;
      desde += latin.startsWith('\r\n', desde) ? 2 : 1;
      const crudo = bytes.subarray(desde, latin.lastIndexOf('endstream', fin));
      flujo = cuerpo.slice(0, marca).includes('/FlateDecode') ? inflateSync(crudo) : crudo;
    }
    objetos.set(Number(encontrado[1]), { diccionario: marca >= 0 ? cuerpo.slice(0, marca) : cuerpo, flujo });
    cabecera.lastIndex = fin;
  }
  return objetos;
}

function referencia(diccionario: string, clave: string): number | null {
  const encontrada = new RegExp(`/${clave}\\s+(\\d+) 0 R`, 'u').exec(diccionario);
  return encontrada ? Number(encontrada[1]) : null;
}

interface MapaUnicode {
  bytes: number;
  textos: Map<number, string>;
}

const hexadecimal = (cifras: string) => Number.parseInt(cifras, HEXADECIMAL);
const utf16 = (cifras: string) =>
  String.fromCharCode(...(cifras.match(new RegExp(`.{${CIFRAS_UTF16}}`, 'gu')) ?? []).map(hexadecimal));

function tramoUnicode(textos: Map<number, string>, desde: number, hasta: number, destino: string): void {
  if (destino.startsWith('[')) {
    for (const [indice, cifras] of [...destino.matchAll(/<([0-9a-fA-F]+)>/gu)].entries()) {
      textos.set(desde + indice, utf16(cifras[1] ?? ''));
    }
    return;
  }
  const base = destino.slice(1, -1);
  const prefijo = utf16(base.slice(0, -CIFRAS_UTF16));
  const ultimo = hexadecimal(base.slice(-CIFRAS_UTF16));
  for (let codigo = desde; codigo <= hasta; codigo += 1) {
    textos.set(codigo, prefijo + String.fromCharCode(ultimo + codigo - desde));
  }
}

function mapaUnicode(cmap: string): MapaUnicode {
  const textos = new Map<number, string>();
  const pares = [...cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/gu)].map(([, bloque]) => bloque ?? '').join('\n');
  for (const [, codigo, texto] of pares.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/gu)) {
    textos.set(hexadecimal(codigo ?? ''), utf16(texto ?? ''));
  }
  for (const [, tramos] of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/gu)) {
    for (const [, desde, hasta, destino] of (tramos ?? '').matchAll(
      /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]+>|\[[^\]]*\])/gu,
    )) {
      tramoUnicode(textos, hexadecimal(desde ?? ''), hexadecimal(hasta ?? ''), destino ?? '');
    }
  }
  const espacio = /begincodespacerange\s*<([0-9a-fA-F]+)>/u.exec(cmap);
  return { bytes: (espacio?.[1]?.length ?? 2) / 2, textos };
}

const ESCAPES_PDF: Record<string, number> = Object.fromEntries(
  [...'nrtbf()\\'].map((letra, indice) => [letra, '\n\r\t\b\f()\\'.charCodeAt(indice)]),
);

function escapePdf(contenido: string, posicion: number): { byte: number | null; largo: number } {
  const siguiente = contenido.charAt(posicion + 1);
  const conocido = ESCAPES_PDF[siguiente];
  if (conocido !== undefined) {
    return { byte: conocido, largo: 2 };
  }
  const octal = /^[0-7]+/u.exec(contenido.slice(posicion + 1, posicion + 1 + CIFRAS_OCTALES));
  if (octal) {
    return { byte: Number.parseInt(octal[0], OCTAL) % VALORES_DE_UN_BYTE, largo: 1 + octal[0].length };
  }
  return { byte: /^[\r\n]?$/u.test(siguiente) ? null : siguiente.charCodeAt(0), largo: 2 };
}

function cadenaLiteral(contenido: string, inicio: number): { bytes: number[]; fin: number } {
  const bytes: number[] = [];
  let profundidad = 1;
  let posicion = inicio + 1;
  while (posicion < contenido.length) {
    const letra = contenido.charAt(posicion);
    if (letra === '\\') {
      const { byte, largo } = escapePdf(contenido, posicion);
      if (byte !== null) {
        bytes.push(byte);
      }
      posicion += largo;
      continue;
    }
    if (letra === '(') {
      profundidad += 1;
    } else if (letra === ')') {
      profundidad -= 1;
    }
    if (profundidad === 0) {
      return { bytes, fin: posicion + 1 };
    }
    bytes.push(letra.charCodeAt(0));
    posicion += 1;
  }
  return { bytes, fin: posicion };
}

const PIEZA_DE_CONTENIDO = /\s+|\(|<(?!<)[0-9a-fA-F\s]*>|\[|\]|<<|>>|\/[^\s/[\]()<>{}%]+|[^\s/[\]()<>{}%]+/uy;
const PINTAN_TEXTO = new Set(['Tj', 'TJ', "'", '"']);
const MUEVEN_EL_TEXTO = new Set(['Td', 'TD', 'Tm', 'T*', 'BT', 'ET']);

type Matriz = readonly [number, number, number, number, number, number];
const IDENTIDAD: Matriz = [1, 0, 0, 1, 0, 0];

function multiplicar(m: Matriz, n: Matriz): Matriz {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

interface Lectura {
  fuentes: Map<string, MapaUnicode>;
  fuente: MapaUnicode | undefined;
  tamano: number;
  nombre: string;
  numeros: number[];
  cadenas: number[][];
  pila: Matriz[];
  ctm: Matriz;
  tm: Matriz;
  salida: string;
  letra: Map<number, number>;
  textos: Map<number, string>;
}

export interface PaginaPdf {
  texto: string;
  letra: Map<number, number>;
  textos: Map<number, string>;
}

function traducir(fuente: MapaUnicode | undefined, bytes: readonly number[]): string {
  let texto = '';
  const ancho = fuente?.bytes ?? 1;
  for (let indice = 0; fuente && indice + ancho <= bytes.length; indice += ancho) {
    const codigo = bytes.slice(indice, indice + ancho).reduce((valor, byte) => valor * VALORES_DE_UN_BYTE + byte, 0);
    texto += fuente.textos.get(codigo) ?? '';
  }
  return texto;
}

const CENTESIMAS = 100;
const matriz = (numeros: readonly number[]): Matriz => {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = numeros.slice(-IDENTIDAD.length);
  return [a, b, c, d, e, f];
};

function pintar(lectura: Lectura): void {
  const texto = lectura.cadenas.map((cadena) => traducir(lectura.fuente, cadena)).join('');
  const total = multiplicar(lectura.tm, lectura.ctm);
  const puntos = Math.round(
    lectura.tamano * Math.sqrt(Math.abs(total[0] * total[3] - total[1] * total[2])) * CENTESIMAS,
  );
  const letras = texto.replace(/\s+/gu, '').length;
  lectura.letra.set(puntos / CENTESIMAS, (lectura.letra.get(puntos / CENTESIMAS) ?? 0) + letras);
  lectura.textos.set(puntos / CENTESIMAS, `${lectura.textos.get(puntos / CENTESIMAS) ?? ''} ${texto}`);
  lectura.salida += texto;
}

const OPERADORES: Record<string, (lectura: Lectura) => void> = {
  q: (lectura) => lectura.pila.push(lectura.ctm),
  Q: (lectura) => {
    lectura.ctm = lectura.pila.pop() ?? IDENTIDAD;
  },
  cm: (lectura) => {
    lectura.ctm = multiplicar(matriz(lectura.numeros), lectura.ctm);
  },
  Tm: (lectura) => {
    lectura.tm = matriz(lectura.numeros);
    lectura.salida += ' ';
  },
  BT: (lectura) => {
    lectura.tm = IDENTIDAD;
    lectura.salida += ' ';
  },
  Tf: (lectura) => {
    lectura.fuente = lectura.fuentes.get(lectura.nombre);
    lectura.tamano = lectura.numeros.at(-1) ?? 0;
  },
};

function leerPieza(lectura: Lectura, pieza: string): void {
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/u.test(pieza)) {
    lectura.numeros.push(Number(pieza));
    return;
  }
  if (pieza.startsWith('<') && pieza !== '<<') {
    const cifras = pieza.slice(1, -1).replace(/\s/gu, '');
    lectura.cadenas.push((cifras.match(/.{1,2}/gu) ?? []).map((par) => hexadecimal(par.padEnd(2, '0'))));
    return;
  }
  if (pieza.startsWith('/')) {
    lectura.nombre = pieza.slice(1);
    return;
  }
  if (!/^[A-Za-z*'"]+$/u.test(pieza)) {
    return;
  }
  if (PINTAN_TEXTO.has(pieza)) {
    pintar(lectura);
  } else if (MUEVEN_EL_TEXTO.has(pieza)) {
    lectura.salida += ' ';
  }
  OPERADORES[pieza]?.(lectura);
  lectura.cadenas = [];
  lectura.numeros = [];
}

function leerContenido(contenido: string, fuentes: Map<string, MapaUnicode>): PaginaPdf {
  const lectura: Lectura = {
    fuentes,
    fuente: undefined,
    tamano: 0,
    nombre: '',
    numeros: [],
    cadenas: [],
    pila: [],
    ctm: IDENTIDAD,
    tm: IDENTIDAD,
    salida: '',
    letra: new Map(),
    textos: new Map(),
  };
  let posicion = 0;
  while (posicion < contenido.length) {
    PIEZA_DE_CONTENIDO.lastIndex = posicion;
    const pieza = PIEZA_DE_CONTENIDO.exec(contenido)?.[0] ?? contenido.charAt(posicion);
    if (pieza === '(') {
      const literal = cadenaLiteral(contenido, posicion);
      lectura.cadenas.push(literal.bytes);
      posicion = literal.fin;
    } else {
      leerPieza(lectura, pieza);
      posicion += pieza.length;
    }
  }
  const textos = new Map([...lectura.textos].map(([puntos, texto]) => [puntos, texto.replace(/\s+/gu, ' ').trim()]));
  return { texto: lectura.salida.replace(/\s+/gu, ' ').trim(), letra: lectura.letra, textos };
}

function fuentesDeLaPagina(objetos: Map<number, ObjetoPdf>, pagina: ObjetoPdf): Map<string, MapaUnicode> {
  const recursos = referencia(pagina.diccionario, 'Resources');
  const diccionario = recursos === null ? pagina.diccionario : (objetos.get(recursos)?.diccionario ?? '');
  const lista = /\/Font\s*<<([\s\S]*?)>>/u.exec(diccionario)?.[1] ?? '';
  const fuentes = new Map<string, MapaUnicode>();
  for (const [, nombre, numero] of lista.matchAll(/\/([^\s/]+)\s+(\d+) 0 R/gu)) {
    const unicode = referencia(objetos.get(Number(numero))?.diccionario ?? '', 'ToUnicode');
    const cmap = unicode === null ? null : objetos.get(unicode)?.flujo;
    if (cmap) {
      fuentes.set(nombre ?? '', mapaUnicode(cmap.toString('latin1')));
    }
  }
  return fuentes;
}

export function leerPdf(bytes: Buffer): PaginaPdf[] {
  const objetos = objetosDelPdf(bytes);
  const raiz = [...objetos.values()].find(
    (objeto) => /\/Type\s*\/Pages\b/u.test(objeto.diccionario) && !/\/Parent\b/u.test(objeto.diccionario),
  );
  assert(raiz, 'El PDF tiene árbol de páginas');
  const paginas: PaginaPdf[] = [];
  const recorrer = (nodo: ObjetoPdf) => {
    const hijos = /\/Kids\s*\[([^\]]*)\]/u.exec(nodo.diccionario);
    if (hijos) {
      for (const [, numero] of (hijos[1] ?? '').matchAll(/(\d+) 0 R/gu)) {
        const hijo = objetos.get(Number(numero));
        assert(hijo, `El PDF tiene el objeto ${numero} de su árbol de páginas`);
        recorrer(hijo);
      }
      return;
    }
    const contenidos = /\/Contents\s*(\[[^\]]*\]|\d+ 0 R)/u.exec(nodo.diccionario)?.[1] ?? '';
    const contenido = [...contenidos.matchAll(/(\d+) 0 R/gu)]
      .map(([, numero]) => objetos.get(Number(numero))?.flujo?.toString('latin1') ?? '')
      .join('\n');
    paginas.push(leerContenido(contenido, fuentesDeLaPagina(objetos, nodo)));
  };
  recorrer(raiz);
  return paginas;
}

export const LETRA_MINIMA_PT = 6.84;
export const LETRA_DE_LECTORES_MAX_PT = 1;
const CARACTERES_DE_UN_TAMANO = 20;

const sinEspacios = (texto: string): string => texto.replace(/\s+/gu, '');

export async function textosDeLectoresImpresos(pagina: Page): Promise<string[]> {
  const textos = await pagina.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.solo-lectores')]
      .filter((elemento) => elemento.getClientRects().length > 0)
      .map((elemento) => elemento.innerText),
  );
  return textos.map(sinEspacios).filter((texto) => texto.length > 0);
}

function principioComun(a: string, b: string): number {
  let iguales = 0;
  while (iguales < a.length && iguales < b.length && a[iguales] === b[iguales]) {
    iguales += 1;
  }
  return iguales;
}

const PRINCIPIO_MINIMO_DE_LECTORES = 2;

function noDeLectores(texto: string, lectores: readonly string[]): string {
  const pendientes = [...lectores];
  let resto = sinEspacios(texto);
  while (resto.length > 0) {
    const comunes = pendientes.map((conocido) => {
      const comun = principioComun(resto, conocido);
      return comun === conocido.length || comun >= PRINCIPIO_MINIMO_DE_LECTORES ? comun : 0;
    });
    const pintado = Math.max(0, ...comunes);
    if (pintado === 0) {
      return resto;
    }
    pendientes.splice(comunes.indexOf(pintado), 1);
    resto = resto.slice(pintado);
  }
  return '';
}

export function letraPequenaDelPdf(paginas: readonly PaginaPdf[], lectores: readonly string[]): string[] {
  return paginas.flatMap(({ letra, textos }, indice) =>
    [...letra]
      .filter(([puntos, caracteres]) => caracteres > 0 && puntos < LETRA_MINIMA_PT)
      .flatMap(([puntos, caracteres]) => {
        const texto = textos.get(puntos) ?? '';
        if (puntos > LETRA_DE_LECTORES_MAX_PT) {
          return [`página ${indice + 1}: ${puntos} pt, ${caracteres} caracteres: «${texto}»`];
        }
        const resto = noDeLectores(texto, lectores);
        return resto ? [`página ${indice + 1}: ${puntos} pt sin ser texto para lectores de pantalla: «${resto}»`] : [];
      }),
  );
}

export function comprobarLetraDelPdf(
  paginas: readonly PaginaPdf[],
  folio: (indice: number) => string | null,
  lectores: readonly string[],
): void {
  assert.deepEqual(letraPequenaDelPdf(paginas, lectores), [], `Ningún texto del PDF baja de ${LETRA_MINIMA_PT} pt`);
  for (const [indice, { letra }] of paginas.entries()) {
    const legibles = [...letra].filter(([puntos]) => puntos >= LETRA_MINIMA_PT).reduce((suma, [, n]) => suma + n, 0);
    const propias = legibles - (folio(indice)?.length ?? 0);
    assert(propias >= CARACTERES_DE_UN_TAMANO, `La página ${indice + 1} lleva texto legible (${propias} caracteres)`);
  }
}

export function comprobarCorrespondenciaAnual(
  etiquetas: readonly string[],
  valores: readonly string[],
  grafico: readonly string[],
): void {
  assert(etiquetas.length > 0 && etiquetas.length === valores.length, 'La serie tiene años y cifras');
  for (const [i, etiqueta] of etiquetas.entries()) {
    assert.equal(grafico[i * 2 + 1]?.trim(), etiqueta.trim(), `Año de la columna ${i + 1}`);
    assert.equal(grafico[i * 2]?.trim(), valores[i]?.replace(/\*$/u, '').trim(), `Cifra de la columna ${i + 1}`);
  }
}
export async function serieAnualEnPantalla(pagina: Page): Promise<boolean> {
  const figura = pagina.locator('#informe .ib-figura-ancha');
  if ((await figura.count()) === 0) {
    return false;
  }
  assert(await figura.isVisible(), 'El gráfico anual está visible en pantalla');
  const serie = await pagina.locator('#informe').evaluate((informe) => ({
    grafico: [...informe.querySelectorAll('.ib-figura-ancha svg text')].map((n) => n.textContent ?? ''),
    etiquetas: [...informe.querySelectorAll('.ib-serie-papel thead th')].map((n) => n.textContent ?? ''),
    valores: [...informe.querySelectorAll('.ib-serie-papel tbody td')].map((n) => n.textContent ?? ''),
  }));
  comprobarCorrespondenciaAnual(serie.etiquetas, serie.valores, serie.grafico);
  return true;
}
export async function serieAnualEnPapel(pagina: Page, presente: boolean): Promise<string[]> {
  if (!presente) {
    return [];
  }
  assert.equal(await pagina.locator('#informe .ib-figura-ancha').isVisible(), false, 'El gráfico no se imprime');
  assert(await pagina.locator('#informe .ib-serie-papel').isVisible(), 'La tabla anual se imprime');
  const tabla = await textoVisible(pagina, '#informe', [], '.ib-serie-papel');
  assert(tabla.length > 0, 'La tabla anual conserva texto');
  return tabla;
}

export async function comprobarContextosEnPantalla(pagina: Page): Promise<void> {
  const informe = pagina.locator('#informe');
  for (const tarjeta of await informe.locator(TARJETAS_DE_CONTEXTO.join(', ')).all()) {
    assert(await tarjeta.isVisible(), 'La tarjeta de contexto sigue visible en pantalla');
  }
  const apartados = await informe.evaluate((raiz, selector) => {
    const breve = raiz.matches('.informe-breve') ? raiz : raiz.querySelector('.informe-breve');
    return [...raiz.querySelectorAll<HTMLElement>(selector)].map((apartado) => ({
      clase: apartado.className,
      delInforme: apartado.parentElement === breve,
      oculto: apartado.hidden && apartado.getClientRects().length === 0,
      conContenido: (apartado.textContent ?? '').trim().length > 0,
    }));
  }, APARTADOS_DE_CONSULTA);
  assert(apartados.length > 0, 'El informe conserva sus apartados de consulta');
  assert.deepEqual(
    apartados.filter(({ delInforme, oculto, conContenido }) => !(delInforme && oculto && conContenido)),
    [],
    'Los apartados de consulta siguen en el informe, ocultos y con su contenido',
  );
  assert(
    await informe.locator('.ib-cierre [data-origen-datos]').isVisible(),
    'El botón «Origen de los datos» está a la vista',
  );
}

function comprobarTablaEnPdf(paginas: readonly PaginaPdf[], tabla: readonly string[], total: number): void {
  const papel = papelSinFolio(
    paginas.map(({ texto }) => texto),
    (indice) => `${indice + 1}/${total}`,
  );
  assert.deepEqual(faltanEnElPapel(papel, tabla), [], 'La tabla anual completa llega al PDF');
}

interface MedidaDelCorchete {
  rects: number;
  ancho: number;
  izquierda: number;
  derecha: number;
  arriba: number;
  base: number;
  linea: number;
  patillas: number[];
}

async function comprobarTablaDelEjemplo(ejemplo: Page): Promise<void> {
  const serie = await ejemplo.locator('main').evaluate((informe) => ({
    grafico: [...informe.querySelectorAll('.ib-figura-ancha svg text')].map((n) => n.textContent ?? ''),
    etiquetas: [...informe.querySelectorAll('.ib-serie-papel thead th')].map((n) => n.textContent ?? ''),
    valores: [...informe.querySelectorAll('.ib-serie-papel tbody td')].map((n) => n.textContent ?? ''),
  }));
  comprobarCorrespondenciaAnual(serie.etiquetas, serie.valores, serie.grafico);
  await ejemplo.emulateMedia({ media: 'print' });
  await estabilizar(ejemplo);
  assert.equal(await ejemplo.locator('main .ib-figura-ancha').isVisible(), false);
  assert(await ejemplo.locator('main .ib-serie-papel').isVisible());
}

async function corcheteDelEjemplo(pagina: Page, origen: string): Promise<Record<string, MedidaDelCorchete>> {
  const ejemplo = await pagina.context().newPage();
  const medidas: Record<string, MedidaDelCorchete> = {};
  try {
    assert.equal((await ejemplo.goto(`${origen}/informe-ejemplo.html`))?.status(), ESTADO_HTTP.correcto);
    for (const media of ['screen'] as const) {
      await ejemplo.emulateMedia({ media });
      await estabilizar(ejemplo);
      const medida = await ejemplo.locator('main .ib-columnas-v2').evaluate((grafico): MedidaDelCorchete => {
        const svg = grafico as SVGSVGElement;
        const trazo = svg.querySelector<SVGPathElement>('path[fill="none"]');
        const rotulo = [...svg.querySelectorAll<SVGTextElement>('text')].find((t) => t.textContent?.includes('%'));
        const puntos = (trazo?.getAttribute('d')?.match(/-?[\d.]+/gu) ?? []).map(Number);
        const caja = rotulo?.getBBox();
        const linea = puntos[3] ?? Number.NaN;
        return {
          rects: svg.querySelectorAll('rect').length,
          ancho: svg.viewBox.baseVal.width,
          izquierda: caja?.x ?? Number.NaN,
          derecha: (caja?.x ?? Number.NaN) + (caja?.width ?? 0),
          arriba: caja?.y ?? Number.NaN,
          base: Number(rotulo?.getAttribute('y')),
          linea,
          patillas: [(puntos[1] ?? Number.NaN) - linea, (puntos[7] ?? Number.NaN) - linea],
        };
      });
      const donde = `ejemplo, ${media}: ${JSON.stringify(medida)}`;
      assert.equal(medida.rects, 0, `Nada tapa el corchete (${donde})`);
      assert(
        medida.patillas.every((largo) => largo > 0),
        `El corchete tiene sus dos patillas (${donde})`,
      );
      assert(medida.izquierda >= 0 && medida.derecha <= medida.ancho && medida.arriba >= 0, `Rótulo dentro (${donde})`);
      assert(medida.linea - medida.base >= LINEA_BAJO_EL_ROTULO, `Rótulo por encima de la línea (${donde})`);
      medidas[media] = medida;
    }
    await comprobarTablaDelEjemplo(ejemplo);
  } finally {
    await ejemplo.close();
  }
  return medidas;
}
const LINEA_BAJO_EL_ROTULO = 3;

async function imprimir(pagina: Page, destino: string) {
  await pagina.evaluate(() => {
    const ventana = window as unknown as ConImpresiones & Window;
    ventana.impresiones = 0;
    ventana.print = () => {
      ventana.impresiones += 1;
    };
  });
  await pagina.locator('#informe #imprimir').click();
  await pagina.locator('#conversacion .rc-documento .rc-doc-acciones button').click();
  const impresiones = await pagina.evaluate(() => (window as unknown as ConImpresiones).impresiones);
  assert.equal(impresiones, 2, 'Los dos «Imprimir o guardar en PDF» llaman a window.print');
  if (pagina.context().browser()?.browserType().name() !== 'chromium') {
    return { archivo: null, bytes: 0, sha256: null, impresiones, paginas: 0 };
  }
  await comprobarContextosEnPantalla(pagina);
  const serie = await serieAnualEnPantalla(pagina);
  const pantalla = await textoVisible(pagina, '#informe', SOLO_EN_PANTALLA);
  const pies = await textoVisible(pagina, '#informe', SOLO_EN_PANTALLA, PIE_DEL_INFORME);
  await pagina.emulateMedia({ media: 'print' });
  await estabilizar(pagina);
  await comprobarHojasImpresas(pagina);
  const lectores = await textosDeLectoresImpresos(pagina);
  const tablaAnual = await serieAnualEnPapel(pagina, serie);
  await pagina.pdf({ path: destino, format: 'A4', printBackground: true });
  await pagina.emulateMedia({ media: null });
  const bytes = readFileSync(destino);
  assert.equal(bytes.subarray(0, CABECERA_PDF.length).toString(), CABECERA_PDF);
  assert(bytes.includes(Buffer.from('%%EOF')), 'El PDF debe estar terminado');
  const leido = leerPdf(bytes);
  const paginas = comprobarPdfDelInforme(
    leido.map(({ texto }) => texto),
    pantalla,
  );
  comprobarTablaEnPdf(leido, tablaAnual, paginas);
  comprobarLetraDelPdf(leido, (indice) => `${indice + 1}/${paginas}`, lectores);
  comprobarPaginasConCuerpo(
    leido.map(({ texto }) => texto),
    (indice) => `${indice + 1}/${paginas}`,
    pies,
  );
  return { archivo: destino, bytes: bytes.length, sha256: huella(bytes), impresiones, paginas };
}

const MENSAJES_DE_LA_COPIA = { preparar: 'PREPARAR_PAQUETE', estado: 'ESTADO_DEL_PAQUETE' };

async function copiaCompleta(mensajes: typeof MENSAJES_DE_LA_COPIA): Promise<boolean> {
  const contenedor = navigator.serviceWorker;
  const registro = await contenedor.ready;
  const estado = await new Promise<{ completo?: unknown }>((responder) => {
    const escuchar = ({ data }: MessageEvent) => {
      if (data?.type === mensajes.estado) {
        contenedor.removeEventListener('message', escuchar);
        responder(data);
      }
    };
    contenedor.addEventListener('message', escuchar);
    contenedor.startMessages();
    registro.active?.postMessage({ type: mensajes.preparar });
  });
  return estado.completo === true;
}

export async function prepararCopia(pagina: Page): Promise<void> {
  await pagina.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
    timeout: PLAZO_PAQUETE_MS,
  });
  await pagina.waitForFunction(copiaCompleta, MENSAJES_DE_LA_COPIA, { timeout: PLAZO_PAQUETE_MS });
}

async function contenidoInforme(pagina: Page) {
  const texto = await pagina.locator('#informe').innerText();
  const estilos = await pagina.locator('#informe').evaluate((informe) => {
    const campos = [
      'display',
      'color',
      'background-color',
      'font-family',
      'font-size',
      'line-height',
      'padding',
      'margin',
      'border',
      'width',
      'height',
    ];
    return [...informe.querySelectorAll('h1,h2,.semana,.franja,.segmento,.tarjeta')].map((elemento) => {
      const css = getComputedStyle(elemento);
      return {
        etiqueta: elemento.tagName,
        clase: elemento.className,
        css: Object.fromEntries(campos.map((campo) => [campo, css.getPropertyValue(campo)])),
      };
    });
  });
  assert(texto.trim().length > 0 && estilos.length > 0, 'Informe materializado y con estilos computados');
  return { texto, estilos };
}

export async function recargarSinRedTrasElPortal(pagina: Page, idioma: Idioma, origen: string) {
  const recarga = await pagina.reload({ waitUntil: 'load' });
  assert.equal(recarga?.status(), ESTADO_HTTP.noDisponible, 'Sin red, detrás del portal, la página da 503');
  const parte = pagina.locator(`main > section[lang="${idioma}"]`);
  const enlace = parte.locator('a');
  const sinRed = {
    estado: recarga?.status(),
    titulo: await parte.locator('h1').innerText(),
    parrafos: await parte.locator('p').allInnerTexts(),
    destino: new URL((await enlace.getAttribute('href')) ?? '', pagina.url()).pathname,
    webGuardada: await pagina.locator('#informe, #hoja-de-ruta, #conversacion').count(),
  };
  const textos = TEXTOS_INSTALACION[idioma];
  assert.deepEqual(
    sinRed,
    {
      estado: ESTADO_HTTP.noDisponible,
      titulo: textos['sin-conexion.titulo-principal'],
      parrafos: [textos['servicio.acceso-sin-conexion'], textos['sin-conexion.volver']],
      destino: new URL('inicio.html', `${origen}/`).pathname,
      webGuardada: 0,
    },
    'Sin red, detrás del portal, la página de estado de Faro: su título, el aviso de acceso y su enlace aprobados',
  );
  return sinRed;
}

export async function probarRecorrido(opciones: {
  pagina: Page;
  fixture: Fixture;
  idioma: Idioma;
  salida: string;
  sinServidor?: (pagina: Page) => Promise<unknown>;
}) {
  const { pagina, fixture, idioma, salida } = opciones;
  await pagina.addInitScript((elegido) => {
    localStorage.setItem('faro-idioma', elegido);
    localStorage.setItem('faro-modo-elegido', 'ia-off');
  }, idioma);
  assert.equal((await pagina.goto(`${fixture.origen}/recorrido.html`))?.status(), ESTADO_HTTP.correcto);
  await pagina.waitForFunction((elegido) => document.documentElement.lang === elegido, idioma);
  await prepararCopia(pagina);
  await informe(pagina, idioma);
  const titulo = await pagina.locator('#informe [data-titulo-pdf]').innerText();
  assert(titulo.trim().length > 0);
  await contenidoInforme(pagina);
  const online = await imprimir(pagina, join(salida, `${idioma}-online.pdf`));
  const corchete = await corcheteDelEjemplo(pagina, fixture.origen);
  const censal = await apartadoCensalDelEjemplo(pagina, fixture.origen, idioma, paginasDelPdf);
  await fixture.apagar();
  await assert.rejects(
    fetch(`${fixture.origen}/inicio.html`, {
      headers: { ...IDENTIDAD_WEB },
      signal: AbortSignal.timeout(PLAZO_INACCESIBILIDAD_MS),
    }),
  );
  const sinServidor = await opciones.sinServidor?.(pagina);
  const sinRed = await recargarSinRedTrasElPortal(pagina, idioma, fixture.origen);
  return { idioma, titulo, online, corchete, censal, sinRed, sinServidor, servidorApagado: true };
}

export async function paginasDelPdf(pagina: Page): Promise<number | null> {
  if (pagina.context().browser()?.browserType().name() !== 'chromium') {
    return null;
  }
  return leerPdf(await pagina.pdf({ format: 'A4', printBackground: true })).length;
}
