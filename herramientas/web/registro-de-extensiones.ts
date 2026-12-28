import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { esObjeto } from '../../src/comun/json.ts';
import type { Extension } from '../../src/plataforma/extension.ts';

const SERVIDOR_DE_EXTENSION = join('servidor', 'extension.ts');
const REGISTRO = 'src/plataforma/extensiones-instaladas.ts';
const EXTENSIONES_DE_LA_RAIZ = 'src/plataforma/extensiones.ts';
export const CARPETAS_DEL_REAL_CON_PAGINAS: readonly string[] = Object.freeze(['administracion']);
const DE_ESTE_ARCHIVO = 'herramientas/web/registro-de-extensiones.ts';

type ExtensionRegistrada = Pick<Extension, 'id' | 'entrada'>;

function esExtensionRegistrada(valor: unknown): valor is ExtensionRegistrada {
  return esObjeto(valor) && typeof valor.id === 'string' && typeof valor.entrada === 'string';
}

export async function extensionesDeLaRaiz(raiz: string): Promise<readonly ExtensionRegistrada[]> {
  const archivo = join(raiz, EXTENSIONES_DE_LA_RAIZ);
  if (!existsSync(archivo)) {
    return [];
  }
  const modulo: unknown = await import(pathToFileURL(archivo).href);
  const extensiones = esObjeto(modulo) ? modulo.EXTENSIONES : undefined;
  if (!(Array.isArray(extensiones) && extensiones.every(esExtensionRegistrada))) {
    throw new Error(
      `${EXTENSIONES_DE_LA_RAIZ} debe exportar EXTENSIONES como una lista de extensiones con id y entrada.`,
    );
  }
  return extensiones;
}

function tieneServidor(web: string, carpeta: string): boolean {
  try {
    return statSync(join(web, carpeta, SERVIDOR_DE_EXTENSION)).isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw new Error(`No se puede comprobar si web/${carpeta}/ tiene ${SERVIDOR_DE_EXTENSION}`, { cause: error });
  }
}

function paginasDe(carpeta: string): number {
  return readdirSync(carpeta, { withFileTypes: true }).reduce((total, entrada) => {
    if (entrada.isDirectory()) {
      return total + paginasDe(join(carpeta, entrada.name));
    }
    return total + Number(entrada.isFile() && entrada.name.endsWith('.html'));
  }, 0);
}

function carpetasConPaginasSinAutoridad(web: string, registradas: ReadonlySet<string>): string[] {
  const admitidas = new Set([...CARPETAS_DEL_REAL_CON_PAGINAS, ...registradas]);
  return (existsSync(web) ? readdirSync(web, { withFileTypes: true }) : [])
    .filter((entrada) => entrada.isDirectory() && !admitidas.has(entrada.name) && !tieneServidor(web, entrada.name))
    .map(({ name }) => ({ carpeta: name, paginas: paginasDe(join(web, name)) }))
    .filter(({ paginas }) => paginas > 0)
    .sort((a, b) => (a.carpeta < b.carpeta ? -1 : Number(a.carpeta > b.carpeta)))
    .map(
      ({ carpeta, paginas }) =>
        `La carpeta web/${carpeta}/ tiene páginas (${paginas}) pero no es una carpeta del real ni de una extensión ` +
        'registrada, y se servirían sin la autoridad de recorrido. ' +
        `Si es una retirada a medias, borra web/${carpeta}/; si es una extensión, restaura su ` +
        `${SERVIDOR_DE_EXTENSION} y su línea en ${REGISTRO}; si es del real, añádela a ` +
        `CARPETAS_DEL_REAL_CON_PAGINAS en ${DE_ESTE_ARCHIVO}.`,
    );
}

function carpetaDeEntrada(entrada: string): string {
  const barra = entrada.indexOf('/');
  return barra > 0 ? entrada.slice(0, barra) : '';
}

export function comprobarRegistroDeExtensiones(web: string, extensiones: readonly ExtensionRegistrada[]): string[] {
  const registradas = new Set(extensiones.map(({ entrada }) => carpetaDeEntrada(entrada)));
  const sinRegistro = (existsSync(web) ? readdirSync(web, { withFileTypes: true }) : [])
    .filter((entrada) => entrada.isDirectory() && !registradas.has(entrada.name) && tieneServidor(web, entrada.name))
    .map(({ name }) => name)
    .sort()
    .map(
      (carpeta) =>
        `La carpeta web/${carpeta}/ tiene ${SERVIDOR_DE_EXTENSION} pero no figura en ${REGISTRO}, y sus páginas se ` +
        `servirían sin la autoridad de recorrido: retira la carpeta web/${carpeta}/ o añade su línea a ${REGISTRO}.`,
    );
  const sinCarpeta = extensiones
    .filter(({ entrada }) => {
      const carpeta = carpetaDeEntrada(entrada);
      return !carpeta || !tieneServidor(web, carpeta);
    })
    .map(
      ({ id, entrada }) =>
        `La extensión «${id}» está registrada con la entrada ${entrada}, pero web/${carpetaDeEntrada(entrada)}/ no ` +
        `tiene ${SERVIDOR_DE_EXTENSION}: quita su línea de ${REGISTRO} o restaura su carpeta.`,
    );
  return [...sinRegistro, ...carpetasConPaginasSinAutoridad(web, registradas), ...sinCarpeta];
}
