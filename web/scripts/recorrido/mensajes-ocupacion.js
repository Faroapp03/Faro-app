import { esTraducible, traducible } from '../textos.js';
import { datoOficial } from './datos-traducidos.js';
import { FASES, MOTIVOS_DE_FASE } from './flujo-ocupacion.js';
import { textoDelMotor } from './traduccion-api.js';

/** @import { Parte } from '../textos.js' */
/** @import { EstadoOcupacion, Fase, Grupo, Motivo } from './flujo-ocupacion.js' */

/**
 * @type {Readonly<Partial<Record<Motivo, (flujo: EstadoOcupacion) => Parte[]>>>}
 */
const AL_EXPLORAR = Object.freeze({
  [MOTIVOS_DE_FASE.LIMITE]: () => [traducible('recorrido.explorar.limite')],
  [MOTIVOS_DE_FASE.SIN_GRUPO]: () => [traducible('recorrido.explorar.sin-grupo')],
  [MOTIVOS_DE_FASE.JERARQUIA]: ({ tituloPadre }) => [
    traducible('recorrido.explorar.dentro-de', { titulo: datoOficial(tituloPadre) }),
  ],
  [MOTIVOS_DE_FASE.VOLVER]: ({ padre, tituloPadre }) => [
    padre
      ? traducible('recorrido.explorar.volvemos-a', { titulo: datoOficial(tituloPadre) })
      : traducible('recorrido.explorar.volvemos-al-principio'),
  ],
});

/**
 * @param {EstadoOcupacion} estado
 * @param {Grupo} [grupo]
 * @returns {Array<Parte | null>}
 */
function alConfirmar({ motivo }, grupo) {
  if (!grupo) {
    return [];
  }
  const conLista = Boolean(grupo.ocupaciones?.length);
  const titulo = { titulo: datoOficial(grupo.titulo) };
  const eligeEnLaLista = conLista ? traducible('recorrido.ocupacion.elige-en-lista') : null;
  if (motivo === MOTIVOS_DE_FASE.VOLVER) {
    return [traducible('recorrido.ocupacion.volvemos-a-grupo', titulo), eligeEnLaLista];
  }
  if (motivo === MOTIVOS_DE_FASE.JERARQUIA) {
    return [traducible('recorrido.ocupacion.grupo-te-dedicas', titulo), eligeEnLaLista];
  }
  const porLoQueDices = grupo.cita
    ? traducible('recorrido.ocupacion.por-lo-que-dices', { ...titulo, cita: grupo.cita })
    : traducible('recorrido.ocupacion.creo-que', titulo);
  return [
    porLoQueDices,
    traducible(conLista ? 'recorrido.ocupacion.te-dedicas-elige' : 'recorrido.ocupacion.te-dedicas'),
  ];
}

/**
 * @param {EstadoOcupacion} estado
 * @returns {Parte[]}
 */
function alPreguntar({ motivo, clasificacion }) {
  const deLaIa = clasificacion?.pregunta;
  if (!deLaIa) {
    return [];
  }
  const pregunta = esTraducible(deLaIa.texto) ? deLaIa.texto : textoDelMotor(deLaIa.texto, deLaIa.idioma);
  if (motivo === MOTIVOS_DE_FASE.VOLVER) {
    return [traducible('recorrido.ocupacion.volvemos-a-pregunta'), pregunta];
  }
  return [pregunta];
}

/** @param {EstadoOcupacion} estado @returns {Parte[]} */
function alEsperar({ motivo }) {
  return [
    traducible(
      motivo === MOTIVOS_DE_FASE.OTRA_COSA ? 'recorrido.ocupacion.otras-palabras' : 'recorrido.ocupacion.otra-vez',
    ),
  ];
}

/** @param {EstadoOcupacion} flujo @returns {Parte[]} */
function alExplorar(flujo) {
  const porMotivo = AL_EXPLORAR[flujo.motivo];
  return porMotivo ? porMotivo(flujo) : [traducible('recorrido.explorar.inicio')];
}

/**
 * @type {Readonly<Partial<Record<Fase, (flujo: EstadoOcupacion, grupo?: Grupo) => Parte[]>>>}
 */
const POR_FASE = Object.freeze({
  [FASES.CONFIRMANDO]: alConfirmar,
  [FASES.RESPONDIENDO]: alPreguntar,
  [FASES.ESPERANDO]: alEsperar,
  [FASES.EXPLORANDO]: alExplorar,
});

/**
 * @param {EstadoOcupacion} flujo
 * @param {Grupo} [grupo]
 * @returns {Parte[]}
 */
export function mensajeDeFase(flujo, grupo = flujo.grupo ?? undefined) {
  const mensaje = POR_FASE[flujo.fase];
  return mensaje ? mensaje(flujo, grupo).filter(Boolean) : [];
}
