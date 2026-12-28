import { frase, lista } from '../comun/formato.ts';
import type { Idioma } from '../comun/idioma.ts';
import type { TextosInforme } from './textos-informe.ts';
import type { Camino, Competencia, TareaInforme } from './tipos-informe.ts';

const MAX_TAREAS_POR_CAMINO = 2;

interface EscrituraCaminos {
  textos: TextosInforme['caminos'];
  idioma: Idioma;
}

function competenciasDe(tareas: readonly TareaInforme[]): Competencia[] {
  const porUri = new Map(
    tareas.flatMap((tarea) => tarea.competencias).map((competencia) => [competencia.uri, competencia]),
  );
  return [...porUri.values()];
}

function tareasQueMasCambian(tareas: readonly TareaInforme[]): TareaInforme[] {
  return tareas
    .filter((tarea) => tarea.franja === 'alta')
    .sort((a, b) => b.peso - a.peso || (b.valor ?? 0) - (a.valor ?? 0))
    .slice(0, MAX_TAREAS_POR_CAMINO);
}

function tareasQueMenosCambian(tareas: readonly TareaInforme[]): TareaInforme[] {
  return tareas
    .filter((tarea) => tarea.franja === 'baja')
    .sort((a, b) => b.peso - a.peso || (a.valor ?? 0) - (b.valor ?? 0))
    .slice(0, MAX_TAREAS_POR_CAMINO);
}

function caminoMasCambia(altas: readonly TareaInforme[], { textos, idioma }: EscrituraCaminos): Camino {
  const dedicaMucho = altas.every((tarea) => tarea.tiempo === 'mucho');
  const nombres = altas.map((tarea) => tarea.nombre);
  return {
    tipo: 'mas-cambia',
    titulo: textos.usarLaIa(
      lista(
        nombres.map((nombre) => nombre.toLowerCase()),
        idioma,
      ),
    ),
    porque: textos.porqueMasCambia(frase(nombres, idioma), altas.length > 1, dedicaMucho),
    tareas: altas.map((tarea) => tarea.id),
    competencias: competenciasDe(altas),
  };
}

function caminoSigueSiendoTuyo(bajas: readonly TareaInforme[], { textos, idioma }: EscrituraCaminos): Camino {
  return {
    tipo: 'sigue-siendo-tuyo',
    titulo: textos.reforzar,
    porque: textos.porqueSigueSiendoTuyo(
      frase(
        bajas.map((tarea) => tarea.nombre),
        idioma,
      ),
      bajas.length > 1,
    ),
    tareas: bajas.map((tarea) => tarea.id),
    competencias: competenciasDe(bajas),
  };
}

export function caminos(tareas: readonly TareaInforme[], escritura: EscrituraCaminos): Camino[] {
  const propuestos: Camino[] = [];
  const altas = tareasQueMasCambian(tareas);
  if (altas.length) {
    propuestos.push(caminoMasCambia(altas, escritura));
  }
  const bajas = tareasQueMenosCambian(tareas);
  if (bajas.length) {
    propuestos.push(caminoSigueSiendoTuyo(bajas, escritura));
  }
  return propuestos.filter((camino) => camino.competencias.length > 0);
}
