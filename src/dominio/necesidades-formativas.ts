import { codigosCno, MAX_GRUPOS } from './contexto.ts';
import type { Lengua } from './lengua.ts';
import type { BloqueDeLaFicha, CompetenciaPedida, FichaSepe, NecesidadesDeLaOcupacion } from './tipos-necesidades.ts';
import type { Datos } from './tipos-paquete.ts';

const BLOQUES_DE_LA_FICHA: readonly BloqueDeLaFicha[] = ['tecnicas', 'digitales', 'personales', 'idiomas'];

function competenciaEnsenada({ competencia, porcentaje, destrezas }: CompetenciaPedida): CompetenciaPedida {
  const llanas = destrezas?.map(({ destreza, porcentaje: valor }) => ({ destreza, porcentaje: valor }));
  return { competencia, porcentaje, ...(llanas ? { destrezas: llanas } : {}) };
}

function soloLoQueSeEnsena(ficha: FichaSepe): FichaSepe {
  const competencias: FichaSepe['competencias'] = {};
  for (const bloque of BLOQUES_DE_LA_FICHA) {
    const lista = ficha.competencias[bloque];
    if (lista) {
      competencias[bloque] = lista.map(competenciaEnsenada);
    }
  }
  const { ocupacion, anio, url, competencias_ia } = ficha;
  return { ocupacion, anio, url, competencias, competencias_ia };
}

function tieneCompetencias(ficha: FichaSepe): boolean {
  return BLOQUES_DE_LA_FICHA.some((bloque) => (ficha.competencias[bloque]?.length ?? 0) > 0);
}

export function necesidadesDe(
  datos: Datos,
  esco: string | null,
  isco08: string,
  lengua: Lengua,
): NecesidadesDeLaOcupacion[] {
  const necesidades = datos.necesidades;
  if (!necesidades) {
    return [];
  }
  const codigos = codigosCno(datos, esco, isco08);
  if (codigos.length > MAX_GRUPOS) {
    return [];
  }
  const sinCifras = new Set(necesidades.todo_a_cero);
  const fichas = codigos.flatMap((cno11) => {
    const ficha = necesidades.ocupaciones[cno11];
    return ficha && tieneCompetencias(ficha)
      ? [{ ...soloLoQueSeEnsena(ficha), cno11, conCifras: !sinCifras.has(cno11) }]
      : [];
  });
  for (const ficha of fichas) {
    lengua.original(ficha.ocupacion, 'es');
    for (const bloque of BLOQUES_DE_LA_FICHA) {
      for (const { competencia } of ficha.competencias[bloque] ?? []) {
        lengua.original(competencia, 'es');
      }
    }
  }
  return fichas;
}
