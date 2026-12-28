import { fichaDeGrupo } from './api.js';
import { anularEmparejamiento, estado, oficialesDeLosGrupos } from './estado.js';

/** @import { Eleccion } from './flujo-ocupacion.js' */
/** @import { FichaDeGrupo } from './traduccion-api.js' */
/**
 * @typedef {{ retiradas: { cuantas: number, de: string } }} GruposCargados
 */

/** @param {Eleccion} eleccion */
function mismosGrupos(eleccion) {
  return (
    estado.ocupacion?.isco08 === eleccion.isco08 && estado.ocupacion?.isco08Secundario === eleccion.isco08Secundario
  );
}

/** @param {Eleccion} eleccion */
function mismaEleccion(eleccion) {
  return mismosGrupos(eleccion) && estado.ocupacion?.esco === eleccion.esco;
}

/**
 * @param {Eleccion} eleccion
 * @param {FichaDeGrupo} principal
 */
function tituloDeLaOcupacion(eleccion, principal) {
  const ocupacion = principal.ocupaciones.find((candidata) => candidata.esco === eleccion.esco);
  return ocupacion?.titulo || principal.titulo;
}

function olvidarEstimaciones() {
  for (const tarea of estado.tareas) {
    tarea.estimacion = null;
    tarea.estimadaPara = null;
  }
}

/**
 * @returns {number}
 */
function olvidarLoDeOtrosGrupos() {
  const vigentes = new Set(oficialesDeLosGrupos().map((tareaOficial) => tareaOficial.id));
  const antes = estado.tareas.length;
  estado.tareas = estado.tareas.filter(
    (tarea) => !tarea.marcada || (tarea.oficial !== null && vigentes.has(tarea.oficial)),
  );
  for (const tarea of estado.tareas) {
    if (!tarea.marcada) {
      anularEmparejamiento(tarea);
    }
  }
  return antes - estado.tareas.length;
}

/**
 * @param {Eleccion} eleccion
 * @param {string} palabra
 * @returns {Promise<GruposCargados>}
 */
export async function cargarGruposElegidos(eleccion, palabra) {
  const [principal, secundario] = await Promise.all([
    fichaDeGrupo(eleccion.isco08),
    eleccion.isco08Secundario ? fichaDeGrupo(eleccion.isco08Secundario) : null,
  ]);
  const cambianLosGrupos = !mismosGrupos(eleccion);
  const anterior = estado.ocupacion?.titulo ?? '';
  if (!mismaEleccion(eleccion)) {
    olvidarEstimaciones();
  }
  estado.ocupacion = { ...eleccion, palabra, titulo: tituloDeLaOcupacion(eleccion, principal) };
  estado.grupos = { principal, secundario };
  if (!cambianLosGrupos) {
    return { retiradas: { cuantas: 0, de: anterior } };
  }
  const cuantas = olvidarLoDeOtrosGrupos();
  return { retiradas: { cuantas, de: anterior } };
}
