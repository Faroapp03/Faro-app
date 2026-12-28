import listaImportada from '../../datos/nombres.json' with { type: 'json' };
import { leerArchivoDelPaquete, soltarArchivoDelPaquete } from './archivo-del-paquete.ts';
import { esFormaDe, esListaDe, esTexto, type Guarda } from './json.ts';
import { ListaOrdenada } from './lista-ordenada.ts';
import { sinAcentos } from './texto.ts';

const SIGNOS_DEL_NOMBRE = /['’·.]/g;
const SOLO_ASCII_IMPRIMIBLE = /^[\x20-\x7e]*$/;
export const CON_MAYUSCULA_INICIAL = /^\p{Lu}\p{Ll}/u;

const MAX_LETRAS_SIN_RAIZ = 4;
const TERMINACION_DE_GENERO_Y_NUMERO = /(?:as|os|es|a|o|e|s)$/;

interface ListaOficial {
  readonly nombres: readonly string[];
  readonly apellidos: readonly string[];
  readonly tambien_oficio: readonly string[];
  readonly oficios: readonly string[];
  readonly palabras_corrientes: readonly string[];
}

const esListaOficial: Guarda<ListaOficial> = esFormaDe({
  nombres: esListaDe(esTexto),
  apellidos: esListaDe(esTexto),
  tambien_oficio: esListaDe(esTexto),
  oficios: esListaDe(esTexto),
  palabras_corrientes: esListaDe(esTexto),
});

export class ListaDeNombresMalFormada extends Error {
  override name = 'ListaDeNombresMalFormada';
}

function listaComprobada(): ListaOficial {
  const lista = leerArchivoDelPaquete(listaImportada);
  soltarArchivoDelPaquete(listaImportada);
  if (!esListaOficial(lista)) {
    throw new ListaDeNombresMalFormada('datos/nombres.json no tiene la forma de la lista de nombres');
  }
  return lista;
}

function conjuntosDeLaLista(lista: ListaOficial): {
  readonly nombresDePila: ListaOrdenada;
  readonly apellidos: ListaOrdenada;
  readonly tambienOficio: ListaOrdenada;
  readonly oficios: ListaOrdenada;
  readonly palabrasCorrientes: ListaOrdenada;
} {
  return {
    nombresDePila: new ListaOrdenada(lista.nombres),
    apellidos: new ListaOrdenada(lista.apellidos),
    tambienOficio: new ListaOrdenada(lista.tambien_oficio),
    oficios: new ListaOrdenada(lista.oficios),
    palabrasCorrientes: new ListaOrdenada(lista.palabras_corrientes),
  };
}

const LISTA = conjuntosDeLaLista(listaComprobada());

const OFICIOS_DEL_DICCIONARIO: ReadonlySet<string> = new Set(['manya', 'mir', 'mossa', 'rider', 'urbano']);

export interface SegunLaLista {
  readonly forma: string;
  readonly dePila: boolean;
  readonly apellido: boolean;
  readonly oficio: boolean;
  readonly noEsNombre: boolean;
}

export function formaDeNombre(palabra: string): string {
  return (SOLO_ASCII_IMPRIMIBLE.test(palabra) ? palabra.toLowerCase() : sinAcentos(palabra)).replace(
    SIGNOS_DEL_NOMBRE,
    '',
  );
}

function raiz(forma: string): string {
  return forma.length > MAX_LETRAS_SIN_RAIZ ? forma.replace(TERMINACION_DE_GENERO_Y_NUMERO, '') : forma;
}

export function segunLaLista(palabra: string): SegunLaLista {
  const forma = formaDeNombre(palabra);
  const deLosDatos = raiz(forma);
  return {
    forma,
    dePila: LISTA.nombresDePila.has(forma),
    apellido: LISTA.apellidos.has(forma),
    oficio: LISTA.tambienOficio.has(forma) || OFICIOS_DEL_DICCIONARIO.has(forma),
    noEsNombre: LISTA.oficios.has(deLosDatos) || LISTA.palabrasCorrientes.has(deLosDatos),
  };
}
