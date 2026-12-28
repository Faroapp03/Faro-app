import { tareasDelGrupo } from '../../motores/ocupaciones/src/index.ts';

const MUESTRAS_POR_GRUPO = 2;

export function proyectar(datos) {
  const porId = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([id, fila]) => [id, fn(fila, id)]));
  const ocupaciones = porId(datos.esco.ocupaciones, ({ titulo, isco08, alternativos, descripcion, competencias }) => ({
    titulo,
    isco08,
    alternativos,
    descripcion,
    competencias: [...(competencias ?? [])],
  }));
  const grupos = new Set(Object.values(ocupaciones).map((x) => x.isco08));
  const tareas = [...grupos].flatMap((grupo) => tareasDelGrupo(datos, grupo).slice(0, MUESTRAS_POR_GRUPO));
  const deTareas = (fn) => Object.fromEntries(tareas.map(({ id, corto }) => [id, fn(id, corto)]));
  return {
    esco: { ocupaciones, competencias: datos.esco.competencias.map(([, nombre]) => [null, nombre]) },
    clasificaciones: {
      isco08_es: datos.clasificaciones.isco08_es,
      cno11: porId(datos.clasificaciones.cno11, ({ titulo }) => ({ titulo })),
      isco08_a_cno11: porId(datos.clasificaciones.isco08_a_cno11, (filas) => filas.map(({ cno11 }) => ({ cno11 }))),
    },
    eures: { ocupaciones: datos.eures.ocupaciones },
    ocupados: { cataluna_cno2: datos.ocupados.cataluna_cno2, cataluna_cno3: datos.ocupados.cataluna_cno3 },
    oit: {
      tareas: deTareas((id) => {
        const { isco08, indice } = datos.oit.tareas[id];
        return { isco08, indice };
      }),
    },
    textos: { tareas: deTareas((_, corto) => ({ corto: corto.es })) },
    catalan: {
      ocupaciones: datos.catalan.ocupaciones,
      grupos: datos.catalan.grupos,
      grupos_cno11: datos.catalan.grupos_cno11,
      tareas: deTareas((_, corto) => ({ corto: corto.ca })),
    },
  };
}
