import { crear } from '../dom.js';
import { escribir } from '../idioma.js';
import { traducible } from '../textos.js';
import { datoOficial } from './datos-traducidos.js';
import { crearSelectorTiempo, escribirNombreOficial } from './fila-tarea.js';
import { formatearNota } from './formato.js';

/** @import { Parte } from '../textos.js' */
/** @import { Tarea, TareaOficialDelGrupo } from './estado.js' */

/**
 * @typedef {Object} OpcionesDeLaLista
 * @property {Map<string, Tarea>} marcadas
 * @property {Map<string, string>} usadas
 * @property {boolean} conGrupo
 * @property {(tareaOficial: TareaOficialDelGrupo, marcada: boolean) => void} alMarcar
 */

/**
 * @param {{ id: string }} tareaOficial
 * @returns {string}
 */
export function idDeCasilla(tareaOficial) {
  return `marca-${tareaOficial.id}`;
}

/**
 * @param {TareaOficialDelGrupo} tareaOficial
 * @param {boolean} conGrupo
 */
function crearDetalles(tareaOficial, conGrupo) {
  const nota = escribir(
    crear('small'),
    traducible('recorrido.tarea.nota-oit', { nota: formatearNota(tareaOficial.nota) }),
  );
  if (!conGrupo) {
    return [nota];
  }
  const grupo = traducible('recorrido.tarea.de-grupo', { grupo: datoOficial(tareaOficial.grupo) });
  return [nota, escribir(crear('small', { className: 'rc-grupo-isco' }), grupo)];
}

/**
 * @param {TareaOficialDelGrupo} tareaOficial
 * @param {Pick<OpcionesDeLaLista, 'conGrupo' | 'alMarcar'> & {
 *   marcada?: Tarea | undefined, usadaEn?: string | undefined }} opciones
 */
function crearCasilla(tareaOficial, { marcada, usadaEn, conGrupo, alMarcar }) {
  const casilla = crear('input', { type: 'checkbox', id: idDeCasilla(tareaOficial), checked: Boolean(marcada) });
  const bloqueada = Boolean(usadaEn) && !marcada;
  casilla.disabled = bloqueada;
  casilla.addEventListener('change', () => alMarcar(tareaOficial, casilla.checked));
  const usada = bloqueada
    ? [escribir(crear('small'), traducible('recorrido.tarea.ya-la-cuentas', { tarea: usadaEn }))]
    : [];
  return crear(
    'label',
    { className: 'rc-opcion' },
    casilla,
    escribirNombreOficial(crear('strong'), tareaOficial),
    ...crearDetalles(tareaOficial, conGrupo),
    ...usada,
  );
}

/**
 * @param {TareaOficialDelGrupo} tareaOficial
 * @param {OpcionesDeLaLista} opciones
 */
function crearFila(tareaOficial, opciones) {
  const marcada = opciones.marcadas.get(tareaOficial.id);
  const usadaEn = opciones.usadas.get(tareaOficial.id);
  const fila = crear(
    'li',
    { className: 'rc-marcable' },
    crearCasilla(tareaOficial, { conGrupo: opciones.conGrupo, alMarcar: opciones.alMarcar, marcada, usadaEn }),
  );
  if (!marcada) {
    return fila;
  }
  fila.dataset.tarea = String(marcada.id);
  fila.append(crearSelectorTiempo(marcada, (elemento) => escribirNombreOficial(elemento, tareaOficial)));
  return fila;
}

/**
 * @param {OpcionesDeLaLista & { titulo: Parte, tituloVisible?: boolean, tareas: TareaOficialDelGrupo[] }} lista
 * @returns {HTMLFieldSetElement}
 */
export function crearListaOficial({ titulo, tituloVisible = false, tareas, ...opciones }) {
  return crear(
    'fieldset',
    { className: 'rc-oficiales' },
    escribir(crear('legend', tituloVisible ? {} : { className: 'solo-lectores' }), titulo),
    crear('ul', { className: 'rc-marcables' }, ...tareas.map((tareaOficial) => crearFila(tareaOficial, opciones))),
  );
}
