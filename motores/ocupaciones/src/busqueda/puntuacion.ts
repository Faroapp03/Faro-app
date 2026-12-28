import { estaEnLosOrdenados } from '../../../../src/comun/lista-ordenada.ts';
import type { Consulta } from './consulta.ts';
import { type OcupacionIndexada, pesoEnElNombre } from './indice.ts';
import { coincidencia } from './palabras.ts';

export type ConsultaParaPuntuar = Pick<Consulta, 'palabras' | 'frase' | 'peso' | 'pesoTotal' | 'nombres'> &
  Partial<Pick<Consulta, 'oficio' | 'complemento' | 'expresiones'>>;
export type OcupacionParaPuntuar = Pick<OcupacionIndexada, 'nombres' | 'frases' | 'descripcion' | 'pesoNombres'> &
  Partial<Pick<OcupacionIndexada, 'inicioComplemento'>>;

export const PUNTOS_FRASE_EXACTA = 100;
const PUNTOS_FRASE_CONTENIDA = 80;
const PUNTOS_PALABRAS = 70;
const PARTE_POR_LO_QUE_EXPLICA = 0.5;
const MAX_PUNTOS_DESCRIPCION = 10;
const FACTOR_SOLO_LUGAR = 0.5;
const FACTOR_SOLO_COMPLEMENTO = 0.75;
const FACTOR_EXPRESION_ROTA = 1;

function mejorCoincidencia(palabra: string, otras: string[], soloDerivadas: (otra: string) => boolean): number {
  let mejor = 0;
  for (const otra of otras) {
    const valor = coincidencia(palabra, otra, soloDerivadas(otra));
    if (valor > mejor) {
      mejor = valor;
    }
    if (mejor === 1) {
      return mejor;
    }
  }
  return mejor;
}

function pesoRespaldado(unas: string[], otras: string[], consulta: ConsultaParaPuntuar, deLaBusqueda: boolean): number {
  return unas.reduce((suma, una) => {
    const soloDerivadas = (otra: string) => consulta.nombres.has(deLaBusqueda ? una : otra);
    return suma + consulta.peso(una) * mejorCoincidencia(una, otras, soloDerivadas);
  }, 0);
}

function explicado(nombre: string[], inicio: number, consulta: ConsultaParaPuntuar): number {
  return nombre.reduce((suma, una, j) => {
    const soloDerivadas = (otra: string) => consulta.nombres.has(otra);
    return (
      suma + consulta.peso(una) * mejorCoincidencia(una, consulta.palabras, soloDerivadas) * pesoEnElNombre(j, inicio)
    );
  }, 0);
}

function coincideCon(palabras: readonly string[], nombre: string[], consulta: ConsultaParaPuntuar): boolean {
  return palabras.some((palabra) => mejorCoincidencia(palabra, nombre, () => consulta.nombres.has(palabra)) > 0);
}

function factorDeLoQueCubre(nombre: string[], consulta: ConsultaParaPuntuar): number {
  return factorDeLasPartes(nombre, consulta) * factorDeLasExpresiones(nombre, consulta);
}

function factorDeLasExpresiones(nombre: string[], consulta: ConsultaParaPuntuar): number {
  let factor = 1;
  for (const [una, otra] of consulta.expresiones ?? []) {
    if (coincideCon([una], nombre, consulta) !== coincideCon([otra], nombre, consulta)) {
      factor *= FACTOR_EXPRESION_ROTA;
    }
  }
  return factor;
}

function factorDeLasPartes(nombre: string[], consulta: ConsultaParaPuntuar): number {
  const { oficio, complemento } = consulta;
  if (!oficio?.length) {
    return 1;
  }
  if (oficio.length !== consulta.palabras.length && !coincideCon(oficio, nombre, consulta)) {
    return FACTOR_SOLO_LUGAR;
  }
  const nucleo = oficio.filter((palabra) => !complemento?.has(palabra));
  return complemento?.size && nucleo.length && !coincideCon(nucleo, nombre, consulta) ? FACTOR_SOLO_COMPLEMENTO : 1;
}

function puntosDelNombre(ocupacion: OcupacionParaPuntuar, i: number, consulta: ConsultaParaPuntuar): number {
  const nombre = ocupacion.nombres[i] as string[];
  if (!nombre.length) {
    return 0;
  }
  const frase = ocupacion.frases[i] as string;
  if (frase === consulta.frase) {
    return PUNTOS_FRASE_EXACTA;
  }
  const cubre = pesoRespaldado(consulta.palabras, nombre, consulta, true) / consulta.pesoTotal;
  if (cubre === 0) {
    return 0;
  }
  const inicio = ocupacion.inicioComplemento?.[i] ?? nombre.length;
  const explica = explicado(nombre, inicio, consulta) / (ocupacion.pesoNombres[i] as number);
  const base = frase.includes(consulta.frase) ? PUNTOS_FRASE_CONTENIDA : PUNTOS_PALABRAS;
  const puntos = base * cubre * (1 - PARTE_POR_LO_QUE_EXPLICA + PARTE_POR_LO_QUE_EXPLICA * explica);
  return puntos * factorDeLoQueCubre(nombre, consulta);
}

function puntuar(ocupacion: OcupacionParaPuntuar, consulta: ConsultaParaPuntuar): number {
  let mejor = 0;
  for (let i = 0; i < ocupacion.nombres.length; i++) {
    mejor = Math.max(mejor, puntosDelNombre(ocupacion, i, consulta));
  }
  if (mejor === 0) {
    return 0;
  }
  const enDescripcion = consulta.palabras.filter((palabra) =>
    estaEnLosOrdenados(ocupacion.descripcion, palabra),
  ).length;
  return mejor + Math.min(MAX_PUNTOS_DESCRIPCION, (MAX_PUNTOS_DESCRIPCION * enDescripcion) / consulta.palabras.length);
}

export function puntuarFormas(ocupacion: OcupacionParaPuntuar, formas: ConsultaParaPuntuar[]): number {
  return Math.max(0, ...formas.map((forma) => puntuar(ocupacion, forma)));
}
