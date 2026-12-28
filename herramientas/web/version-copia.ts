import { createHash } from 'node:crypto';
import { tokenizer } from 'acorn';
import { EXTENSIONES } from '../../src/plataforma/extensiones.ts';
import type { Catalogo } from './servicio/servicio-publicado.ts';

const LETRAS_VERSION = 16;
const SALTO_DE_LINEA = /[\n\r\u2028\u2029]/;
export const PAGINAS_CON_VERSION: ReadonlySet<string> = new Set([
  'recorrido.html',
  ...EXTENSIONES.flatMap(({ paginasConVersion }) => paginasConVersion),
]);
const MARCADOR_VERSION = /(<meta name="faro-version-copia" content=")([a-f0-9]{16})("\s*\/>)/gu;
export const VERSION_VACIA = '0000000000000000';
export function marcadorNormalizado(archivo: string, bytes: Uint8Array): Uint8Array {
  if (!PAGINAS_CON_VERSION.has(archivo)) {
    return bytes;
  }
  const texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if ([...texto.matchAll(MARCADOR_VERSION)].length !== 1) {
    throw new Error(`${archivo}: marcador de versión inválido`);
  }
  return new TextEncoder().encode(
    texto.replace(MARCADOR_VERSION, (_m, a: string, _v: string, b: string) => `${a}${VERSION_VACIA}${b}`),
  );
}
export function fijarMarcador(archivo: string, bytes: Uint8Array, version: string): Uint8Array {
  if (!/^[a-f0-9]{16}$/u.test(version)) {
    throw new Error('Versión inválida');
  }
  const texto = new TextDecoder().decode(marcadorNormalizado(archivo, bytes));
  return new TextEncoder().encode(
    texto.replace(MARCADOR_VERSION, (_m, a: string, _v: string, b: string) => `${a}${version}${b}`),
  );
}

export function codigoNormalizado(codigo: string): string {
  const piezas: string[] = [];
  let fin: number | undefined;
  for (const pieza of tokenizer(codigo, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true })) {
    if (fin !== undefined) {
      piezas.push(SALTO_DE_LINEA.test(codigo.slice(fin, pieza.start)) ? '\n' : ' ');
    }
    piezas.push(codigo.slice(pieza.start, pieza.end));
    fin = pieza.end;
  }
  return piezas.join('');
}

export interface FormaDeLaCopia {
  readonly catalogo: Catalogo;
  readonly paginasConVersion: readonly string[];
  readonly codigo: Readonly<Record<string, string>>;
  readonly cabeceras: Readonly<Record<string, string>>;
}

function campo(suma: ReturnType<typeof createHash>, contenido: string | Uint8Array): void {
  const bytes = typeof contenido === 'string' ? new TextEncoder().encode(contenido) : contenido;
  suma.update(`${bytes.length}:`);
  suma.update(bytes);
}

function porRuta(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

function huellaSinMarcador(ruta: string, bytesDe: (archivo: string) => Uint8Array): string {
  return createHash('sha256')
    .update(marcadorNormalizado(ruta, bytesDe(ruta)))
    .digest('hex');
}

export function huellaDeLaCopia(forma: FormaDeLaCopia, bytesDe: (archivo: string) => Uint8Array): string {
  const suma = createHash('sha256');
  const entradas = [...forma.catalogo].sort(([a], [b]) => porRuta(a, b));
  campo(suma, `catalogo ${entradas.length}`);
  for (const [ruta, huella, clase] of entradas) {
    campo(suma, ruta);
    campo(suma, clase);
    campo(suma, PAGINAS_CON_VERSION.has(ruta) ? huellaSinMarcador(ruta, bytesDe) : huella);
  }
  const paginas = [...new Set(forma.paginasConVersion)].sort();
  campo(suma, `paginas con version ${paginas.length}`);
  for (const ruta of paginas) {
    campo(suma, ruta);
    campo(suma, huellaSinMarcador(ruta, bytesDe));
  }
  for (const ruta of Object.keys(forma.codigo).sort()) {
    campo(suma, `codigo ${ruta}`);
    campo(suma, codigoNormalizado(forma.codigo[ruta] ?? ''));
  }
  for (const nombre of Object.keys(forma.cabeceras).sort()) {
    campo(suma, `cabecera ${nombre}`);
    campo(suma, forma.cabeceras[nombre] ?? '');
  }
  return suma.digest('hex').slice(0, LETRAS_VERSION);
}

export function problemasDeMarcadores(
  publicados: readonly string[],
  version: string,
  leer: (pagina: string) => string,
): string[] {
  return [...PAGINAS_CON_VERSION]
    .filter((pagina) => publicados.includes(pagina))
    .flatMap((pagina) => {
      const coincidencias = [...leer(pagina).matchAll(MARCADOR_VERSION)];
      return coincidencias.length === 1 && coincidencias[0]?.[2] === version
        ? []
        : [`${pagina}: versión de copia incorrecta`];
    });
}

export function problemasDeVersion(
  actual: string,
  esperadas: { readonly catalogo: string; readonly contenido: string },
  ruta: string,
): string[] {
  const arreglo = '(corrígelo con npm run web:preparar)';
  if (actual !== esperadas.catalogo) {
    return [`${ruta}: VERSION es «${actual}» y su CATALOGO da «${esperadas.catalogo}» ${arreglo}`];
  }
  return actual === esperadas.contenido
    ? []
    : [`${ruta}: VERSION es «${actual}» y el contenido da «${esperadas.contenido}» ${arreglo}`];
}
