import { textosOrdenados } from '../../../../src/comun/lista-ordenada.ts';
import type { Datos } from '../../../../src/dominio/tipos-paquete.ts';
import { inicioDelComplemento } from './complemento.ts';
import { delSepe, formasCompletas } from './denominaciones.ts';
import { DENOMINACIONES_DE_DICCIONARIO, nombreRetirado } from './denominaciones-de-diccionario.ts';
import { denominacionesCastellanas, denominacionesCatalanas } from './denominaciones-oficiales.ts';
import { rarezaAjustada } from './genericas.ts';
import { enFormaComun, formaComun, fraseSinGenero, palabrasDe } from './palabras.ts';
import { palabrasDeNombre } from './palabras-de-nombre.ts';

export interface OcupacionIndexada {
  readonly esco: string;
  readonly isco08: string;
  readonly nombres: readonly string[][];
  readonly frases: readonly string[];
  readonly descripcion: readonly string[];
  readonly pesoNombres: readonly number[];
  readonly inicioComplemento: readonly number[];
}

export function pesoEnElNombre(posicion: number, inicio: number): number {
  return posicion >= inicio ? FACTOR_COMPLEMENTO_NOMBRE : 1;
}

const FACTOR_COMPLEMENTO_NOMBRE = 0.5;

type OcupacionSinPesos = Omit<OcupacionIndexada, 'pesoNombres'>;

export interface Indice {
  ocupaciones: OcupacionIndexada[];
  rareza: Map<string, number>;
  apariciones: Map<string, number[]>;
  vocabulario: string[];
  porGrupo: Map<string, number[]>;
  formasDeTitulos: Map<string, string[]>;
}

interface ReservaCatalana {
  indice: Indice;
  propias: Set<string>;
}

const indicesPorDatos = new WeakMap<Datos, Indice>();
const reservasCatalanas = new WeakMap<Datos, ReservaCatalana | null>();

type UnaCopia = (texto: string) => string;

function anotar(mapa: Map<string, number[]>, clave: string, posicion: number): void {
  const lista = mapa.get(clave);
  if (lista) {
    lista.push(posicion);
  } else {
    mapa.set(clave, [posicion]);
  }
}

function unaCopiaDeCadaPalabra(): UnaCopia {
  const vistas = new Map<string, string>();
  return (palabra) => {
    const vista = vistas.get(palabra);
    if (vista !== undefined) {
      return vista;
    }
    vistas.set(palabra, palabra);
    return palabra;
  };
}

function palabrasDeLaDescripcion(ocupacion: Datos['esco']['ocupaciones'][string], unaCopia: UnaCopia): string[] {
  return textosOrdenados(palabrasDe(ocupacion.descripcion ?? '').map((palabra) => unaCopia(formaComun(palabra))));
}

function prepararOcupacion(
  esco: string,
  ocupacion: Datos['esco']['ocupaciones'][string],
  { nombres, descripcion }: { nombres: readonly string[]; descripcion: readonly string[] },
  unaCopia: UnaCopia,
): OcupacionSinPesos {
  const variantes = nombres.map((variante) => variante.trim()).filter(Boolean);
  return {
    esco,
    isco08: ocupacion.isco08,
    nombres: variantes.map((variante) => palabrasDe(variante).map((palabra) => unaCopia(formaComun(palabra)))),
    frases: variantes.map(fraseSinGenero),
    inicioComplemento: variantes.map(inicioDelComplemento),
    descripcion,
  };
}

function formasDelTitulo(titulo: string): string[] {
  const formas = titulo.split('/').map((forma) => forma.trim());
  const palabras = formas.map((forma) => forma.split(/\s+/).length);
  return formas.length === 2 && formas.every(Boolean) && palabras[0] === palabras[1] ? formas : [];
}

function formasDeTitulos(datos: Datos): Map<string, string[]> {
  const formas = new Map<string, Map<string, string>>();
  for (const { titulo } of Object.values(datos.esco.ocupaciones)) {
    const delTitulo = formasDelTitulo(titulo).map((forma) => [fraseSinGenero(forma), forma] as const);
    for (const [clave] of delTitulo) {
      const distintas = formas.get(clave) ?? new Map<string, string>();
      for (const [claveDeLaForma, forma] of delTitulo) {
        if (!distintas.has(claveDeLaForma)) {
          distintas.set(claveDeLaForma, forma);
        }
      }
      formas.set(clave, distintas);
    }
  }
  return new Map(
    [...formas]
      .filter(([, distintas]) => distintas.size > 1)
      .map(([clave, distintas]) => [clave, [...distintas.values()]]),
  );
}

function construirIndice(datos: Datos, nombresDe: (esco: string) => string[], castellano?: Indice): Indice {
  const unaCopia = unaCopiaDeCadaPalabra();
  const preparadas = Object.entries(datos.esco.ocupaciones).map(([esco, ocupacion], posicion) =>
    prepararOcupacion(
      esco,
      ocupacion,
      {
        nombres: nombresDe(esco),
        descripcion:
          (castellano ? (castellano.ocupaciones[posicion] as OcupacionIndexada).descripcion : undefined) ??
          palabrasDeLaDescripcion(ocupacion, unaCopia),
      },
      unaCopia,
    ),
  );
  const apariciones = new Map<string, number[]>();
  const porGrupo = new Map<string, number[]>();
  for (const [posicion, ocupacion] of preparadas.entries()) {
    for (const palabra of new Set(ocupacion.nombres.flat())) {
      anotar(apariciones, palabra, posicion);
    }
    anotar(porGrupo, ocupacion.isco08, posicion);
  }
  const rareza = new Map(
    [...apariciones].map(([palabra, donde]) => [
      palabra,
      rarezaAjustada(palabra, Math.log(1 + preparadas.length / donde.length)),
    ]),
  );
  const ocupaciones: OcupacionIndexada[] = preparadas.map((ocupacion) => ({
    ...ocupacion,
    pesoNombres: ocupacion.nombres.map((nombre, i) =>
      nombre.reduce(
        (suma, palabra, j) =>
          suma + (rareza.get(palabra) ?? 0) * pesoEnElNombre(j, ocupacion.inicioComplemento[i] ?? nombre.length),
        0,
      ),
    ),
  }));
  const vocabulario = [...apariciones.keys()].sort();
  const titulosDobles = castellano?.formasDeTitulos ?? formasDeTitulos(datos);
  return { ocupaciones, rareza, apariciones, vocabulario, porGrupo, formasDeTitulos: titulosDobles };
}

export function indiceDe(datos: Datos): Indice {
  const guardado = indicesPorDatos.get(datos);
  if (guardado) {
    return guardado;
  }
  const nuevo = construirIndice(datos, nombresCastellanosDe(datos));
  indicesPorDatos.set(datos, nuevo);
  return nuevo;
}

export function nombresCastellanosDe(datos: Datos): (esco: string) => string[] {
  const sepe = delSepe(datos);
  const oficiales = denominacionesCastellanas(datos);
  return (esco) => {
    const ocupacion = datos.esco.ocupaciones[esco];
    if (!ocupacion) {
      return [];
    }
    return [
      ...new Set([
        ...formasCompletas(ocupacion.titulo),
        ...(ocupacion.alternativos ?? []),
        ...(sepe.get(esco)?.nombres ?? []),
        ...(oficiales.get(esco) ?? []),
        ...(DENOMINACIONES_DE_DICCIONARIO.get(esco)?.es ?? []),
      ]),
    ].filter((n) => !nombreRetirado(esco, n, 'es'));
  };
}

function palabrasPropiasDelCatalan(catalan: Indice, castellano: Indice): Set<string> {
  return new Set(catalan.vocabulario.filter((palabra) => !castellano.apariciones.has(palabra)));
}

export function reservaCatalana(datos: Datos): ReservaCatalana | null {
  if (reservasCatalanas.has(datos)) {
    return reservasCatalanas.get(datos) ?? null;
  }
  const catalan = datos.catalan;
  let nueva: ReservaCatalana | null = null;
  if (catalan) {
    const castellano = indiceDe(datos);
    const oficiales = denominacionesCatalanas(datos);
    const indice = construirIndice(
      datos,
      (esco) =>
        [
          ...formasCompletas(catalan.ocupaciones[esco] ?? ''),
          ...(oficiales.get(esco) ?? []),
          ...(DENOMINACIONES_DE_DICCIONARIO.get(esco)?.ca ?? []),
        ].filter((n) => !nombreRetirado(esco, n, 'ca')),
      castellano,
    );
    nueva = { indice, propias: palabrasPropiasDelCatalan(indice, castellano) };
  }
  reservasCatalanas.set(datos, nueva);
  return nueva;
}

export function escritoEnCatalan(reserva: ReservaCatalana, texto: string): boolean {
  const { probables, sinValor } = palabrasDeNombre(texto);
  const nombres = enFormaComun(new Set([...probables, ...sinValor]));
  return palabrasDe(texto)
    .map(formaComun)
    .some((palabra) => reserva.propias.has(palabra) && !nombres.has(palabra));
}
