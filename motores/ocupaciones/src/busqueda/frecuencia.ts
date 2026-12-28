import type { Datos } from '../../../../src/dominio/tipos-paquete.ts';

const TODOS_LOS_GRUPOS = 'total';
const CIFRAS_DEL_SUBGRUPO = 3;

const frecuenciaPorDatos = new WeakMap<Datos, ReadonlyMap<string, number>>();

function ultimaCifra(porAnio: Record<string, { ocupados?: number } | undefined>): number | undefined {
  const ultimo = Object.keys(porAnio).sort().at(-1);
  const cifra = ultimo === undefined ? undefined : porAnio[ultimo]?.ocupados;
  return typeof cifra === 'number' && cifra > 0 ? cifra : undefined;
}

function ocupadosPorSubgrupo(datos: Datos, usados: ReadonlySet<string>): Map<string, number> {
  const ocupados = datos.ocupados;
  if (!ocupados) {
    return new Map();
  }
  const porSubgrupo = publicadosPorSubgrupo(ocupados.cataluna_cno3);
  for (const [dos, subgrupos] of sinCifraPorSubgrupoDeDos(usados, porSubgrupo)) {
    const fila = ocupados.cataluna_cno2[dos];
    const resto = (fila ? (ultimaCifra(fila) ?? 0) : 0) - publicadosDe(dos, porSubgrupo);
    for (const subgrupo of resto > 0 ? subgrupos : []) {
      porSubgrupo.set(subgrupo, resto / subgrupos.length);
    }
  }
  return porSubgrupo;
}

function publicadosPorSubgrupo(
  cno3: Record<string, Record<string, { ocupados?: number } | undefined>>,
): Map<string, number> {
  const porSubgrupo = new Map<string, number>();
  for (const [subgrupo, porAnio] of Object.entries(cno3)) {
    const cifra = ultimaCifra(porAnio);
    if (subgrupo !== TODOS_LOS_GRUPOS && cifra !== undefined) {
      porSubgrupo.set(subgrupo, cifra);
    }
  }
  return porSubgrupo;
}

function sinCifraPorSubgrupoDeDos(usados: ReadonlySet<string>, publicados: ReadonlyMap<string, number>) {
  const sinCifra = new Map<string, string[]>();
  for (const subgrupo of [...usados].filter((s) => !publicados.has(s))) {
    const dos = subgrupo.slice(0, 2);
    sinCifra.set(dos, [...(sinCifra.get(dos) ?? []), subgrupo]);
  }
  return sinCifra;
}

function publicadosDe(dos: string, publicados: ReadonlyMap<string, number>): number {
  return [...publicados].reduce((suma, [tres, cifra]) => suma + (tres.startsWith(dos) ? cifra : 0), 0);
}

export function frecuenciaDeLosGrupos(datos: Datos): ReadonlyMap<string, number> {
  const guardada = frecuenciaPorDatos.get(datos);
  if (guardada) {
    return guardada;
  }
  const subgruposDe = new Map(
    Object.entries(datos.clasificaciones.isco08_a_cno11).map(([isco08, correspondencias]) => [
      isco08,
      new Set(correspondencias.map(({ cno11 }) => cno11.slice(0, CIFRAS_DEL_SUBGRUPO))),
    ]),
  );
  const porSubgrupo = ocupadosPorSubgrupo(datos, new Set([...subgruposDe.values()].flatMap((s) => [...s])));
  const gruposPorSubgrupo = new Map<string, number>();
  for (const subgrupos of subgruposDe.values()) {
    for (const subgrupo of subgrupos) {
      gruposPorSubgrupo.set(subgrupo, (gruposPorSubgrupo.get(subgrupo) ?? 0) + 1);
    }
  }
  const logaritmos = new Map<string, number>();
  for (const [isco08, subgrupos] of subgruposDe) {
    const total = [...subgrupos].reduce(
      (suma, subgrupo) => suma + (porSubgrupo.get(subgrupo) ?? 0) / (gruposPorSubgrupo.get(subgrupo) ?? 1),
      0,
    );
    if (total > 0) {
      logaritmos.set(isco08, Math.log(total));
    }
  }
  const valores = [...logaritmos.values()];
  const minimo = Math.min(...valores);
  const rango = Math.max(...valores) - minimo || 1;
  const frecuencia = new Map([...logaritmos].map(([isco08, valor]) => [isco08, (valor - minimo) / rango]));
  frecuenciaPorDatos.set(datos, frecuencia);
  return frecuencia;
}
