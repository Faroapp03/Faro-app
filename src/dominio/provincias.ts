import type { Idioma } from '../comun/idioma.ts';
import { compararPorCodigo } from '../comun/orden.js';
import type { Lengua } from './lengua.ts';
import type { GrupoContratacion } from './tipos-informe.ts';
import type { DatosObservatori, Provincia, ProvinciasDeLaOcupacion } from './tipos-provincias.ts';

const DE_CADA = 100;

export function periodoDelObservatori(observatori: DatosObservatori, idioma: Idioma): string {
  return observatori.contrato_indefinido.contratos_firmados.periodo[idioma];
}

function deCada100PorRestosMayores(pesos: readonly number[]): number[] {
  const total = pesos.reduce((suma, peso) => suma + peso, 0);
  const partes = pesos.map((peso, posicion) => {
    const resto = (DE_CADA * peso) % total;
    return { posicion, resto, entero: (DE_CADA * peso - resto) / total };
  });
  const faltan = DE_CADA - partes.reduce((suma, { entero }) => suma + entero, 0);
  const porResto = [...partes];
  porResto.sort((a, b) => b.resto - a.resto || a.posicion - b.posicion);
  for (const parte of porResto.slice(0, faltan)) {
    parte.entero += 1;
  }
  return partes.map(({ entero }) => entero);
}

export function provinciasDeLaOcupacion(
  observatori: DatosObservatori | undefined,
  contratacion: readonly GrupoContratacion[],
  lengua: Lengua,
): ProvinciasDeLaOcupacion | null {
  if (!observatori || contratacion.length !== 1) {
    return null;
  }
  const { cno11, grupo } = contratacion[0] as GrupoContratacion;
  const porProvincia = observatori.provincias.cno4[cno11];
  if (!porProvincia) {
    return null;
  }
  const total = Object.values(porProvincia).reduce((suma, contratos) => suma + contratos, 0);
  if (total < observatori.min_base) {
    return null;
  }
  const ordenadas = (Object.entries(porProvincia) as [Provincia, number][]).sort(
    ([provinciaA, contratosA], [provinciaB, contratosB]) =>
      contratosB - contratosA || compararPorCodigo(provinciaA, provinciaB),
  );
  const deCada100 = deCada100PorRestosMayores(ordenadas.map(([, contratos]) => contratos));
  const provincias = ordenadas.map(([provincia, contratos], posicion) => ({
    provincia,
    contratos,
    deCada100: deCada100[posicion] as number,
  }));
  const periodo = periodoDelObservatori(observatori, lengua.idioma);
  return { cno11, grupo, periodo, total, provincias };
}
