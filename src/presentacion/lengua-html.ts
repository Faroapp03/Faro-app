import { IDIOMA_POR_DEFECTO, type Idioma, type IdiomaDeDato } from '../comun/idioma.ts';
import type { Informe, TextoSinTraducir } from '../dominio/tipos-informe.ts';
import { escapar } from './html.ts';

const ESPECIALES_DE_REGEX = /[.*+?^${}()|[\]\\]/g;
const lenguasPorInforme = new WeakMap<Informe, LenguaHtml>();

export interface LenguaHtml {
  idioma: Idioma;
  texto(texto: string): string;
  dato(original: string, mostrado?: string): string;
  idiomaDe(original: string): IdiomaDeDato;
}

function marcador(idiomaDe: ReadonlyMap<string, IdiomaDeDato>): (texto: string) => string {
  if (!idiomaDe.size) {
    return escapar;
  }
  const literales = [...idiomaDe.keys()].map(escapar).sort((a, b) => b.length - a.length);
  const patron = new RegExp(literales.map((literal) => literal.replace(ESPECIALES_DE_REGEX, '\\$&')).join('|'), 'g');
  const idiomaDelEscapado = new Map([...idiomaDe].map(([texto, idioma]) => [escapar(texto), idioma]));
  return (texto) =>
    escapar(texto).replace(patron, (dato) => {
      const idioma = idiomaDelEscapado.get(dato);
      return idioma ? conIdioma(dato, idioma) : dato;
    });
}

function marcadorDeDatos(idiomaDe: ReadonlyMap<string, IdiomaDeDato>): LenguaHtml['dato'] {
  return (original, mostrado = original) => {
    const idioma = idiomaDe.get(original);
    return idioma ? conIdioma(escapar(mostrado), idioma) : escapar(mostrado);
  };
}

export function conIdioma(html: string, idioma: string): string {
  return `<span lang="${escapar(idioma)}">${html}</span>`;
}

export function lenguaDe(informe: Informe): LenguaHtml {
  const guardada = lenguasPorInforme.get(informe);
  if (guardada) {
    return guardada;
  }
  const idioma = informe.idioma ?? IDIOMA_POR_DEFECTO;
  const sinTraducir: TextoSinTraducir[] = informe.sinTraducir ?? [];
  const idiomaDe = new Map(sinTraducir.filter(({ texto }) => texto).map(({ texto, idioma }) => [texto, idioma]));
  const lengua: LenguaHtml = {
    idioma,
    texto: marcador(idiomaDe),
    dato: marcadorDeDatos(idiomaDe),
    idiomaDe: (original) => idiomaDe.get(original) ?? idioma,
  };
  lenguasPorInforme.set(informe, lengua);
  return lengua;
}
