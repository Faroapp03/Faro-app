import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Expression, parseExpressionAt } from 'acorn';
import { rutaFueraDeLaCopia } from '../../../src/plataforma/politica-cache-web.ts';
import { construirServicio } from './construir-servicio.ts';

const ENTRADA = realpathSync(fileURLToPath(new URL('../../../src/service-worker/servicio.js', import.meta.url)));
const PLANTILLA = realpathSync(fileURLToPath(new URL('../../../src/service-worker/generado.js', import.meta.url)));

type ConHuella = readonly (readonly [string, string])[];

export const CLASES = Object.freeze(['instalar', 'adorno', 'demanda', 'seccion', 'comprobado'] as const);
export type ClaseDelCatalogo = (typeof CLASES)[number];

export type Catalogo = readonly (readonly [ruta: string, sha256: string, clase: ClaseDelCatalogo])[];

export interface ValoresDelServicio {
  readonly VERSION: string;
  readonly FIRMAS: ConHuella;
  readonly PAQUETE: string;
  readonly TAMANOS_DEL_PAQUETE: string;
  readonly CATALOGO: Catalogo;
}

export interface ListasDelCatalogo {
  readonly ARCHIVOS: readonly string[];
  readonly BAJO_DEMANDA: readonly string[];
  readonly PAGINAS_DE_SECCIONES: ConHuella;
  readonly HUELLAS_DE_ARCHIVOS: ConHuella;
  readonly COMPROBADOS: ConHuella;
}

export const SOLO_ADORNO = /^(tipografias|imagenes|recursos)\//u;

export class CatalogoImposible extends Error {
  override name = 'CatalogoImposible';
}

function exigirHuellasDeLaCopia(huellas: ReadonlyMap<string, string>, listas: ListasDelCatalogo): void {
  const deLaCopia = new Set([...listas.ARCHIVOS, ...listas.BAJO_DEMANDA]);
  const sobran = [...huellas.keys()].filter((ruta) => !deLaCopia.has(ruta));
  if (sobran.length || huellas.size !== listas.HUELLAS_DE_ARCHIVOS.length) {
    throw new CatalogoImposible(`HUELLAS_DE_ARCHIVOS sobra o repite: ${sobran.join(', ') || 'una ruta repetida'}`);
  }
}

export function catalogoDeListas(listas: ListasDelCatalogo): Catalogo {
  const huellas = new Map(listas.HUELLAS_DE_ARCHIVOS);
  const paginas = new Map(listas.PAGINAS_DE_SECCIONES);
  const comprobados = new Map(listas.COMPROBADOS);
  const vistas = new Set<string>();
  const anotar = (ruta: string) => {
    if (vistas.has(ruta)) {
      throw new CatalogoImposible(`«${ruta}» va en más de una lista de la copia`);
    }
    vistas.add(ruta);
  };
  const conHuella = (ruta: string, huella: string | undefined): string => {
    if (huella === undefined) {
      throw new CatalogoImposible(`«${ruta}» no tiene huella`);
    }
    return huella;
  };
  const deArchivos = listas.ARCHIVOS.map((ruta) => {
    anotar(ruta);
    if (paginas.has(ruta)) {
      if (SOLO_ADORNO.test(ruta)) {
        throw new CatalogoImposible(`«${ruta}» no puede ser a la vez un adorno y una página de una sección`);
      }
      return [ruta, conHuella(ruta, paginas.get(ruta)), 'seccion'] as const;
    }
    return [ruta, conHuella(ruta, huellas.get(ruta)), SOLO_ADORNO.test(ruta) ? 'adorno' : 'instalar'] as const;
  });
  const deDemanda = listas.BAJO_DEMANDA.map((ruta) => {
    anotar(ruta);
    return [ruta, conHuella(ruta, huellas.get(ruta)), 'demanda'] as const;
  });
  const enArchivos = new Set(listas.ARCHIVOS);
  exigirHuellasDeLaCopia(huellas, listas);
  const deSecciones = [...paginas]
    .filter(([ruta]) => !enArchivos.has(ruta))
    .map(([ruta, huella]) => {
      if (!rutaFueraDeLaCopia(ruta)) {
        throw new CatalogoImposible(
          `«${ruta}» es una página de una sección que entra en la copia y no está en ARCHIVOS`,
        );
      }
      anotar(ruta);
      return [ruta, huella, 'seccion'] as const;
    });
  const deComprobados = [...comprobados].map(([ruta, huella]) => {
    anotar(ruta);
    return [ruta, huella, 'comprobado'] as const;
  });
  if (comprobados.size !== listas.COMPROBADOS.length || paginas.size !== listas.PAGINAS_DE_SECCIONES.length) {
    throw new CatalogoImposible('COMPROBADOS o PAGINAS_DE_SECCIONES repiten alguna ruta');
  }
  return Object.freeze([...deArchivos, ...deDemanda, ...deSecciones, ...deComprobados]);
}

export function listasDelCatalogo(catalogo: Catalogo): ListasDelCatalogo {
  const de = (...clases: ClaseDelCatalogo[]) => catalogo.filter(([, , clase]) => clases.includes(clase));
  const enArchivos = catalogo.filter(
    ([ruta, , clase]) =>
      clase === 'instalar' || clase === 'adorno' || (clase === 'seccion' && !rutaFueraDeLaCopia(ruta)),
  );
  const par = ([ruta, huella]: readonly [string, string, ClaseDelCatalogo]) => [ruta, huella] as const;
  const ordenados = (pares: (readonly [string, string])[]) => {
    const porRuta = new Map(pares);
    return [...porRuta.keys()].sort().map((ruta) => [ruta, porRuta.get(ruta) ?? ''] as const);
  };
  return {
    ARCHIVOS: enArchivos.map(([ruta]) => ruta),
    BAJO_DEMANDA: de('demanda').map(([ruta]) => ruta),
    PAGINAS_DE_SECCIONES: ordenados(de('seccion').map(par)),
    HUELLAS_DE_ARCHIVOS: ordenados([...enArchivos, ...de('demanda')].map(par)),
    COMPROBADOS: de('comprobado').map(par),
  };
}

export const VALORES_NEUTROS: ValoresDelServicio = Object.freeze({
  VERSION: '',
  FIRMAS: [],
  PAQUETE: '',
  TAMANOS_DEL_PAQUETE: '{}',
  CATALOGO: [],
});

const FORMAS: Readonly<Record<keyof ValoresDelServicio, 'cadena' | 'tamanos' | 'pares' | 'catalogo'>> = {
  VERSION: 'cadena',
  FIRMAS: 'pares',
  PAQUETE: 'cadena',
  TAMANOS_DEL_PAQUETE: 'tamanos',
  CATALOGO: 'catalogo',
};
const SHA256 = /^[0-9a-f]{64}$/u;
const esCadena = (valor: unknown): valor is string => typeof valor === 'string';
const esPar = (valor: unknown): valor is readonly [string, string] =>
  Array.isArray(valor) && valor.length === 2 && valor.every(esCadena);
const CAMPOS_DE_LA_ENTRADA = 3;
const esEntrada = (valor: unknown): boolean =>
  Array.isArray(valor) &&
  valor.length === CAMPOS_DE_LA_ENTRADA &&
  valor.every(esCadena) &&
  SHA256.test(valor[1] ?? '') &&
  (CLASES as readonly string[]).includes(valor[2] ?? '');

function sonTamanos(texto: string): boolean {
  try {
    const leido: unknown = JSON.parse(texto);
    return (
      typeof leido === 'object' &&
      leido !== null &&
      !Array.isArray(leido) &&
      Object.values(leido).every((tamano) => Number.isSafeInteger(tamano) && tamano >= 0)
    );
  } catch {
    return false;
  }
}

function tieneSuForma(forma: (typeof FORMAS)[keyof ValoresDelServicio], valor: unknown): boolean {
  switch (forma) {
    case 'cadena':
      return esCadena(valor);
    case 'tamanos':
      return esCadena(valor) && sonTamanos(valor);
    case 'pares':
      return Array.isArray(valor) && valor.every(esPar);
    case 'catalogo':
      return (
        Array.isArray(valor) &&
        valor.every(esEntrada) &&
        new Set(valor.map((entrada: string[]) => entrada[0])).size === valor.length
      );
  }
}

export class ServicioIlegible extends Error {
  override name = 'ServicioIlegible';
}

export function servicioConValores(valores: ValoresDelServicio = VALORES_NEUTROS): Promise<string> {
  return construirServicio(ENTRADA, { plantilla: PLANTILLA, valores: { ...valores } });
}

export function lineaDelValor(nombre: keyof ValoresDelServicio): RegExp {
  return new RegExp(`^var ${nombre} = (.*);$`, 'gm');
}

function valorLiteral(nodo: Expression | null): unknown {
  if (nodo?.type === 'Literal' && (typeof nodo.value === 'string' || typeof nodo.value === 'number')) {
    return nodo.value;
  }
  if (nodo?.type === 'ArrayExpression') {
    return nodo.elements.map((elemento) => valorLiteral(elemento?.type === 'SpreadElement' ? null : elemento));
  }
  throw new ServicioIlegible('solo admite literales de cadena, de número y de lista');
}

function literalDeLaLinea(nombre: string, codigo: string): unknown {
  try {
    const nodo = parseExpressionAt(codigo, 0, { ecmaVersion: 'latest' });
    if (nodo.end !== codigo.length) {
      throw new ServicioIlegible('sobra código tras el literal');
    }
    return valorLiteral(nodo);
  } catch (error) {
    throw new ServicioIlegible(`el valor de ${nombre} no es un literal: ${(error as Error).message}`);
  }
}

export function valoresDelServicio(texto: string): ValoresDelServicio {
  const valores = Object.keys(VALORES_NEUTROS).map((nombre) => {
    const lineas = [...texto.matchAll(lineaDelValor(nombre as keyof ValoresDelServicio))];
    if (lineas.length !== 1) {
      throw new ServicioIlegible(`no declara ${nombre} una sola vez en su línea generada`);
    }
    const valor = literalDeLaLinea(nombre, lineas[0]?.[1] ?? '');
    if (!tieneSuForma(FORMAS[nombre as keyof ValoresDelServicio], valor)) {
      throw new ServicioIlegible(`el valor de ${nombre} no tiene la forma de la plantilla`);
    }
    return [nombre, valor] as const;
  });
  return Object.freeze(Object.fromEntries(valores)) as unknown as ValoresDelServicio;
}
