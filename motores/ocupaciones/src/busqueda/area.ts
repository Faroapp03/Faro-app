// Las ocupaciones del área salen de las relaciones oficiales de ESCO (© Unión Europea, ESCO v1.2.1):

import type { Datos } from '../../../../src/dominio/tipos-paquete.ts';
import { esGenerica } from './genericas.ts';
import jerarquia from './grupos-de-competencias.json' with { type: 'json' };
import { type Indice, nombresCastellanosDe } from './indice.ts';
import { formaComun, palabrasDe } from './palabras.ts';

const MAX_PALABRAS_DE_UN_AREA = 3;
const MIN_OCUPACIONES_DEL_AREA = 3;
const MIN_GRUPOS_DEL_AREA = 3;
const MAX_OCUPACIONES_DEL_AREA = 40;
const MAX_GRUPOS_DEL_AREA = 10;
const PESO_DE_LA_COMPETENCIA_DEL_AREA = 2;
const PESO_DEL_NOMBRE = 100;
const MIN_OCUPACIONES_QUE_COMPARTEN = 2;
const PARTE_QUE_COMPARTE = 0.25;
const PRIMERAS_PARA_PARECIDAS = 10;
const MIN_PARECIDO = 0.2;
const PESO_OPCIONAL = 0.5;
const UN_DECIMAL = 10;

interface OcupacionDelArea {
  esco: string;
  isco08: string;
  peso: number;
}

export interface Area {
  texto: string;
  ocupaciones: OcupacionDelArea[];
  grupos: { isco08: string; peso: number }[];
}

interface CompetenciasDelPaquete {
  deCadaOcupacion: Map<string, Set<number>>;
  rareza: Map<number, number>;
}
const competenciasPorDatos = new WeakMap<Datos, CompetenciasDelPaquete>();

function competenciasDelPaquete(datos: Datos): CompetenciasDelPaquete {
  const guardadas = competenciasPorDatos.get(datos);
  if (guardadas) {
    return guardadas;
  }
  const deCadaOcupacion = new Map<string, Set<number>>();
  const df = new Map<number, number>();
  for (const [esco, ocupacion] of Object.entries(datos.esco.ocupaciones)) {
    const suyas = new Set([...(ocupacion.competencias ?? [])].map(([indice]) => indice));
    deCadaOcupacion.set(esco, suyas);
    for (const indice of suyas) {
      df.set(indice, (df.get(indice) ?? 0) + 1);
    }
  }
  const total = deCadaOcupacion.size;
  const rareza = new Map([...df].map(([indice, cuantas]) => [indice, Math.log(total / cuantas)]));
  const preparadas = { deCadaOcupacion, rareza };
  competenciasPorDatos.set(datos, preparadas);
  return preparadas;
}

function llevaElArea(area: readonly string[], palabras: readonly string[]): boolean {
  return area.every((palabra) => palabras.includes(palabra));
}

function vocalDeGenero(palabra: string): string {
  const singular = palabra.replace(/s$/u, '');
  return /[ao]$/u.test(singular) ? singular.slice(-1) : '';
}

function formaConGenero(palabra: string): string {
  return `${formaComun(palabra)}|${vocalDeGenero(palabra)}`;
}

const variablesPorDatos = new WeakMap<Datos, ReadonlySet<string>>();

function generoVariable(datos: Datos): ReadonlySet<string> {
  const guardadas = variablesPorDatos.get(datos);
  if (guardadas) {
    return guardadas;
  }
  const nombresDe = nombresDelPaquete(datos);
  const variables = new Set<string>();
  for (const esco of Object.keys(datos.esco.ocupaciones)) {
    const vocales = new Map<string, Set<string>>();
    for (const palabra of nombresDe(esco).flatMap(palabrasDe)) {
      const forma = formaComun(palabra);
      vocales.set(forma, (vocales.get(forma) ?? new Set<string>()).add(vocalDeGenero(palabra)));
    }
    for (const [forma, distintas] of vocales) {
      if (distintas.size > 1) {
        variables.add(forma);
      }
    }
  }
  variablesPorDatos.set(datos, variables);
  return variables;
}

function formaExacta(datos: Datos): (palabra: string) => string {
  const variables = generoVariable(datos);
  return (palabra) => (variables.has(formaComun(palabra)) ? formaComun(palabra) : formaConGenero(palabra));
}

interface PalabrasDelArea {
  palabras: readonly string[];
  forma: (palabra: string) => string;
}

function textoConElArea(area: PalabrasDelArea, texto: string): boolean {
  return llevaElArea(area.palabras, palabrasDe(texto).map(area.forma));
}

const nombresPorDatos = new WeakMap<Datos, (esco: string) => string[]>();

function nombresDelPaquete(datos: Datos): (esco: string) => string[] {
  const nombresDe = nombresPorDatos.get(datos) ?? nombresCastellanosDe(datos);
  nombresPorDatos.set(datos, nombresDe);
  return nombresDe;
}

function laLlevaConOtroGenero(datos: Datos, esco: string, comun: PalabrasDelArea, exacta: PalabrasDelArea): boolean {
  const nombres = nombresDelPaquete(datos)(esco).filter((nombre) => textoConElArea(comun, nombre));
  return nombres.length > 0 && !nombres.some((nombre) => textoConElArea(exacta, nombre));
}

function bastanParaUnArea(datos: Datos, ocupaciones: readonly string[]): boolean {
  const grupos = new Set(ocupaciones.map((esco) => datos.esco.ocupaciones[esco]?.isco08));
  return ocupaciones.length >= MIN_OCUPACIONES_DEL_AREA && grupos.size >= MIN_GRUPOS_DEL_AREA;
}

function gruposDelArea(area: PalabrasDelArea): Set<string> {
  return new Set(
    Object.entries(jerarquia.grupos)
      .filter(([, titulo]) => textoConElArea(area, titulo))
      .map(([codigo]) => codigo),
  );
}

function competenciasDelArea(datos: Datos, area: PalabrasDelArea, delNombre: readonly string[]): Map<number, number> {
  const competencias = new Map<number, number>();
  const compartidas = new Map<number, number>();
  for (const esco of delNombre) {
    for (const [indice, tipo] of datos.esco.ocupaciones[esco]?.competencias ?? []) {
      if (tipo === 'e') {
        compartidas.set(indice, (compartidas.get(indice) ?? 0) + 1);
      }
    }
  }
  const minimo = Math.max(MIN_OCUPACIONES_QUE_COMPARTEN, delNombre.length * PARTE_QUE_COMPARTE);
  for (const [indice, cuantas] of compartidas) {
    if (cuantas >= minimo) {
      competencias.set(indice, 1);
    }
  }
  const grupos = gruposDelArea(area);
  datos.esco.competencias.forEach((competencia, indice) => {
    const suyos = (jerarquia.competencias[indice] ?? '').split('|');
    if (suyos.some((grupo) => grupos.has(grupo)) || textoConElArea(area, competencia[1] ?? '')) {
      competencias.set(indice, PESO_DE_LA_COMPETENCIA_DEL_AREA);
    }
  });
  return competencias;
}

function parecido(una: ReadonlySet<number>, otra: ReadonlySet<number>): number {
  let comunes = 0;
  for (const indice of una) {
    if (otra.has(indice)) {
      comunes += 1;
    }
  }
  const todas = una.size + otra.size - comunes;
  return todas ? comunes / todas : 0;
}

function pesoDeSusCompetencias(
  ocupacion: Datos['esco']['ocupaciones'][string],
  competencias: Map<number, number>,
  rareza: Map<number, number>,
): number {
  let peso = 0;
  for (const [indice, tipo] of ocupacion.competencias ?? []) {
    const delArea = competencias.get(indice);
    if (delArea) {
      peso += delArea * (rareza.get(indice) ?? 0) * (tipo === 'e' ? 1 : PESO_OPCIONAL);
    }
  }
  return peso;
}

function pesosPorCompetencias(
  datos: Datos,
  competencias: Map<number, number>,
  delNombre: ReadonlySet<string>,
): Map<string, number> {
  const { rareza } = competenciasDelPaquete(datos);
  const pesos = new Map<string, number>();
  for (const [esco, ocupacion] of Object.entries(datos.esco.ocupaciones)) {
    const peso = (delNombre.has(esco) ? PESO_DEL_NOMBRE : 0) + pesoDeSusCompetencias(ocupacion, competencias, rareza);
    if (peso > 0) {
      pesos.set(esco, peso);
    }
  }
  return pesos;
}

function conLasParecidas(datos: Datos, pesos: Map<string, number>): Map<string, number> {
  const { deCadaOcupacion } = competenciasDelPaquete(datos);
  const primeras = [...pesos].sort((a, b) => b[1] - a[1]).slice(0, PRIMERAS_PARA_PARECIDAS);
  const conParecidas = new Map(pesos);
  for (const [esco, peso] of primeras) {
    const suyas = deCadaOcupacion.get(esco) ?? new Set<number>();
    for (const [otra, deLaOtra] of deCadaOcupacion) {
      const cuanto = otra === esco ? 0 : parecido(suyas, deLaOtra);
      if (cuanto >= MIN_PARECIDO) {
        conParecidas.set(otra, Math.max(conParecidas.get(otra) ?? 0, peso * cuanto));
      }
    }
  }
  return conParecidas;
}

function ocupacionesDelArea(
  datos: Datos,
  competencias: Map<number, number>,
  delNombre: ReadonlySet<string>,
): OcupacionDelArea[] {
  const pesos = conLasParecidas(datos, pesosPorCompetencias(datos, competencias, delNombre));
  return [...pesos]
    .map(([esco, peso]) => ({
      esco,
      isco08: datos.esco.ocupaciones[esco]?.isco08 ?? '',
      peso: Math.round(peso * UN_DECIMAL) / UN_DECIMAL,
    }))
    .sort((a, b) => b.peso - a.peso || (a.esco < b.esco ? -1 : 1))
    .slice(0, MAX_OCUPACIONES_DEL_AREA);
}

export function areaDeLaBusqueda(
  datos: Datos,
  indice: Indice,
  oficio: string,
  hayNombreIdentico: boolean,
): Area | undefined {
  const area = [...new Set(palabrasDe(oficio).map(formaComun))];
  if (hayNombreIdentico || !area.length || area.length > MAX_PALABRAS_DE_UN_AREA || area.every(esGenerica)) {
    return undefined;
  }
  const conTodas = indice.ocupaciones
    .filter((ocupacion) => ocupacion.nombres.some((nombre) => llevaElArea(area, nombre)))
    .map((ocupacion) => ocupacion.esco);
  if (!bastanParaUnArea(datos, conTodas)) {
    return undefined;
  }
  const comun: PalabrasDelArea = { palabras: area, forma: formaComun };
  const forma = formaExacta(datos);
  const exacta: PalabrasDelArea = { palabras: [...new Set(palabrasDe(oficio).map(forma))], forma };
  const conSuGenero = conTodas.filter((esco) => !laLlevaConOtroGenero(datos, esco, comun, exacta));
  const soloSuGenero = conSuGenero.length < conTodas.length && bastanParaUnArea(datos, conSuGenero);
  const delNombre = soloSuGenero ? conSuGenero : conTodas;
  const ocupaciones = ocupacionesDelArea(
    datos,
    competenciasDelArea(datos, soloSuGenero ? exacta : comun, delNombre),
    new Set(delNombre),
  );
  const porGrupo = new Map<string, number>();
  for (const { isco08, peso } of ocupaciones) {
    porGrupo.set(isco08, (porGrupo.get(isco08) ?? 0) + peso);
  }
  return {
    texto: palabrasDe(oficio).join(' '),
    ocupaciones,
    grupos: [...porGrupo]
      .map(([isco08, peso]) => ({ isco08, peso: Math.round(peso * UN_DECIMAL) / UN_DECIMAL }))
      .sort((a, b) => b.peso - a.peso)
      .slice(0, MAX_GRUPOS_DEL_AREA),
  };
}
