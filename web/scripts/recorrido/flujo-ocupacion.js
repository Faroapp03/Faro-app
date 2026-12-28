/** @import { Clasificacion, GrupoClasificado, OcupacionEsco } from './traduccion-api.js' */

export const FASES = Object.freeze({
  ESPERANDO: 'esperando',
  CLASIFICANDO: 'clasificando',
  CONFIRMANDO: 'confirmando',
  RESPONDIENDO: 'respondiendo',
  EXPLORANDO: 'explorando',
  RELATANDO: 'relatando',
  ELEGIDA: 'elegida',
});

export const MOTIVOS_DE_FASE = Object.freeze({
  INICIO: 'inicio',
  CLASIFICACION: 'clasificacion',
  LIMITE: 'limite',
  SIN_GRUPO: 'sin-grupo',
  JERARQUIA: 'jerarquia',
  PETICION: 'peticion',
  VOLVER: 'volver',
  OTRA_COSA: 'otra-cosa',
});

export const ORIGENES = Object.freeze({ IA: 'ia', JERARQUIA: 'jerarquia' });

export const MAX_PREGUNTAS = 2;
const CIFRAS_GRUPO_PRIMARIO = 4;
const RAIZ = '';

export const SEPARADOR_DE_RESPUESTAS = '\n';

const DECISIONES = Object.freeze({ CONFIRMAR: 'confirmar', PREGUNTAR: 'preguntar', EXPLORAR: 'explorar' });
const EN_LA_RAIZ = Object.freeze({ padre: RAIZ, tituloPadre: '' });

/**
 * @typedef {typeof FASES[keyof typeof FASES]} Fase
 */
/**
 * @typedef {typeof MOTIVOS_DE_FASE[keyof typeof MOTIVOS_DE_FASE]} Motivo
 */
/**
 * @typedef {typeof ORIGENES[keyof typeof ORIGENES]} Origen
 */
/**
 * @typedef {Omit<GrupoClasificado, 'ocupaciones'> & { ocupaciones: OcupacionEsco[] | null }} Grupo
 */
/**
 * @typedef {{ isco08: string, esco: string | null, isco08Secundario: string | null, origen: Origen | null }} Eleccion
 */
/**
 * @typedef {Object} EstadoOcupacion
 * @property {Fase} fase
 * @property {Motivo} motivo
 * @property {string} texto
 * @property {string} palabra
 * @property {number} preguntasHechas
 * @property {Clasificacion | null} clasificacion
 * @property {Grupo | null} grupo
 * @property {Grupo | null} secundario
 * @property {Origen | null} origen
 * @property {string} padre
 * @property {string} tituloPadre
 * @property {Eleccion | null} eleccion
 * @property {EstadoOcupacion | null} desde
 * @property {Instantanea[]} historial
 */
/**
 * @typedef {Omit<EstadoOcupacion, 'historial' | 'desde'>} Instantanea
 */
/**
 * @typedef {Object} DatosDeLosEventos
 * @property {{ texto: string }} responder
 * @property {{ clasificacion: Clasificacion }} clasificado
 * @property {{}} fallo
 * @property {{ esco: string }} elegirOcupacion
 * @property {{}} soloGrupo
 * @property {{}} otraCosa
 * @property {{}} explorar
 * @property {{ codigo: string, titulo: string }} abrirGrupo
 * @property {{}} contarConPalabras
 * @property {{}} volver
 */
/**
 * @template {keyof DatosDeLosEventos} Tipo
 * @typedef {{ tipo: Tipo } & DatosDeLosEventos[Tipo]} EventoDe
 */
/**
 * @typedef {{ [Tipo in keyof DatosDeLosEventos]: EventoDe<Tipo> }[keyof DatosDeLosEventos]} Evento
 */

/**
 * @type {Set<Fase>}
 */
const FASES_QUE_ADMITEN_RESPUESTA = new Set([
  FASES.ESPERANDO,
  FASES.RESPONDIENDO,
  FASES.CONFIRMANDO,
  FASES.EXPLORANDO,
  FASES.RELATANDO,
]);
/**
 * @type {Set<Fase>}
 */
const FASES_QUE_ADMITEN_EXPLORAR = new Set([FASES.ESPERANDO, FASES.RESPONDIENDO, FASES.CONFIRMANDO]);

/**
 * @type {{ [Tipo in keyof DatosDeLosEventos]: (estado: EstadoOcupacion, evento: EventoDe<Tipo>) => EstadoOcupacion }}
 */
const TRANSICIONES = Object.freeze({
  responder,
  clasificado,
  fallo,
  elegirOcupacion,
  soloGrupo,
  otraCosa,
  explorar,
  abrirGrupo,
  contarConPalabras,
  volver,
});

/**
 * @returns {EstadoOcupacion}
 */
export function estadoInicial() {
  return {
    fase: FASES.ESPERANDO,
    motivo: MOTIVOS_DE_FASE.INICIO,
    texto: '',
    palabra: '',
    preguntasHechas: 0,
    clasificacion: null,
    grupo: null,
    secundario: null,
    origen: null,
    padre: RAIZ,
    tituloPadre: '',
    eleccion: null,
    desde: null,
    historial: [],
  };
}

/**
 * @param {EstadoOcupacion} estado
 * @returns {Instantanea}
 */
function instantanea({ historial: _historial, desde: _desde, ...resto }) {
  return resto;
}

/**
 * @param {EstadoOcupacion} estado
 * @param {Partial<EstadoOcupacion>} cambios
 * @returns {EstadoOcupacion}
 */
function avanzarDesde(estado, cambios) {
  return {
    ...estado,
    ...cambios,
    desde: null,
    historial: [...estado.historial, instantanea(estado)],
  };
}

/**
 * @param {string} isco08
 * @param {string} titulo
 * @returns {Grupo}
 */
function grupoSinDescribir(isco08, titulo) {
  return {
    isco08,
    titulo,
    cita: '',
    sinTareasOit: false,
    referenciasSubgrupo: false,
    sinReferencias: false,
    ocupaciones: null,
  };
}

/**
 * @param {EstadoOcupacion} estado
 * @returns {Partial<EstadoOcupacion>}
 */
function trasPregunta(estado) {
  if (estado.preguntasHechas >= MAX_PREGUNTAS) {
    return { fase: FASES.EXPLORANDO, motivo: MOTIVOS_DE_FASE.LIMITE, ...EN_LA_RAIZ };
  }
  return {
    fase: FASES.RESPONDIENDO,
    motivo: MOTIVOS_DE_FASE.CLASIFICACION,
    preguntasHechas: estado.preguntasHechas + 1,
  };
}

/**
 * @param {EstadoOcupacion} estado
 * @param {Clasificacion} clasificacion
 * @returns {Partial<EstadoOcupacion>}
 */
function faseDeLaDecision(estado, clasificacion) {
  const { decision, grupos, pregunta } = clasificacion;
  const grupo = grupos[0];
  if (decision === DECISIONES.CONFIRMAR && grupo !== undefined) {
    return {
      fase: FASES.CONFIRMANDO,
      motivo: MOTIVOS_DE_FASE.CLASIFICACION,
      grupo,
      secundario: null,
      origen: ORIGENES.IA,
    };
  }
  if (decision === DECISIONES.PREGUNTAR && pregunta?.texto) {
    return trasPregunta(estado);
  }
  return {
    fase: FASES.EXPLORANDO,
    motivo: MOTIVOS_DE_FASE.SIN_GRUPO,
    ...EN_LA_RAIZ,
  };
}

/**
 * @param {EstadoOcupacion} estado
 * @param {DatosDeLosEventos['responder']} evento
 * @returns {EstadoOcupacion}
 */
function responder(estado, { texto }) {
  if (!FASES_QUE_ADMITEN_RESPUESTA.has(estado.fase)) {
    return estado;
  }
  const suma = estado.fase === FASES.RESPONDIENDO;
  return {
    ...estado,
    fase: FASES.CLASIFICANDO,
    texto: suma ? `${estado.texto}${SEPARADOR_DE_RESPUESTAS}${texto}` : texto,
    palabra: suma ? estado.palabra : texto,
    desde: estado,
  };
}

/**
 * @param {EstadoOcupacion} estado
 * @param {Partial<EstadoOcupacion>} cambios
 * @returns {EstadoOcupacion}
 */
function salirDeClasificar(estado, cambios) {
  const anterior = estado.desde;
  const historial = anterior ? [...anterior.historial, instantanea(anterior)] : estado.historial;
  return { ...estado, ...cambios, desde: null, historial };
}

/**
 * @param {EstadoOcupacion} estado
 * @param {DatosDeLosEventos['clasificado']} evento
 * @returns {EstadoOcupacion}
 */
function clasificado(estado, { clasificacion }) {
  if (estado.fase !== FASES.CLASIFICANDO) {
    return estado;
  }
  return salirDeClasificar(estado, { ...faseDeLaDecision(estado, clasificacion), clasificacion });
}

/**
 * @param {EstadoOcupacion} estado
 * @returns {EstadoOcupacion}
 */
function deshacerClasificacion(estado) {
  if (!estado.desde) {
    return estado;
  }
  return { ...estado.desde, preguntasHechas: estado.preguntasHechas };
}

/**
 * @param {EstadoOcupacion} estado
 * @param {string | null} esco
 * @returns {EstadoOcupacion}
 */
function elegir(estado, esco) {
  if (!estado.grupo) {
    return estado;
  }
  const eleccion = {
    isco08: estado.grupo.isco08,
    esco,
    isco08Secundario: estado.secundario?.isco08 ?? null,
    origen: estado.origen,
  };
  return avanzarDesde(estado, { fase: FASES.ELEGIDA, motivo: MOTIVOS_DE_FASE.PETICION, eleccion });
}

/**
 * @param {EstadoOcupacion} estado
 * @param {DatosDeLosEventos['elegirOcupacion']} evento
 * @returns {EstadoOcupacion}
 */
function elegirOcupacion(estado, { esco }) {
  if (estado.fase !== FASES.CONFIRMANDO || !esco) {
    return estado;
  }
  return elegir(estado, esco);
}

/**
 * @param {EstadoOcupacion} estado
 * @returns {EstadoOcupacion}
 */
function soloGrupo(estado) {
  if (estado.fase !== FASES.CONFIRMANDO) {
    return estado;
  }
  return elegir(estado, null);
}

/** @param {EstadoOcupacion} estado @returns {EstadoOcupacion} */
function otraCosa(estado) {
  if (estado.fase !== FASES.CONFIRMANDO) {
    return estado;
  }
  /** @type {Partial<EstadoOcupacion>} */
  const cambios = {
    fase: FASES.ESPERANDO,
    motivo: MOTIVOS_DE_FASE.OTRA_COSA,
    grupo: null,
    secundario: null,
  };
  return avanzarDesde(estado, cambios);
}

/**
 * @param {EstadoOcupacion} estado
 * @returns {EstadoOcupacion}
 */
function explorar(estado) {
  if (!FASES_QUE_ADMITEN_EXPLORAR.has(estado.fase)) {
    return estado;
  }
  return avanzarDesde(estado, { fase: FASES.EXPLORANDO, motivo: MOTIVOS_DE_FASE.PETICION, ...EN_LA_RAIZ });
}

/**
 * @param {EstadoOcupacion} estado
 * @param {DatosDeLosEventos['abrirGrupo']} evento
 * @returns {EstadoOcupacion}
 */
function abrirGrupo(estado, { codigo, titulo }) {
  if (estado.fase !== FASES.EXPLORANDO || !codigo.startsWith(estado.padre)) {
    return estado;
  }
  if (codigo.length < CIFRAS_GRUPO_PRIMARIO) {
    const cambios = { fase: FASES.EXPLORANDO, motivo: MOTIVOS_DE_FASE.JERARQUIA, padre: codigo, tituloPadre: titulo };
    return avanzarDesde(estado, cambios);
  }
  return avanzarDesde(estado, {
    fase: FASES.CONFIRMANDO,
    motivo: MOTIVOS_DE_FASE.JERARQUIA,
    grupo: grupoSinDescribir(codigo, titulo),
    secundario: null,
    origen: ORIGENES.JERARQUIA,
  });
}

/**
 * @param {EstadoOcupacion} estado
 * @returns {EstadoOcupacion}
 */
function contarConPalabras(estado) {
  if (estado.fase !== FASES.EXPLORANDO) {
    return estado;
  }
  return avanzarDesde(estado, { fase: FASES.RELATANDO, motivo: MOTIVOS_DE_FASE.PETICION });
}

/**
 * @param {EstadoOcupacion} estado
 * @returns {EstadoOcupacion}
 */
function volver(estado) {
  if (estado.fase === FASES.CLASIFICANDO) {
    return { ...deshacerClasificacion(estado), motivo: MOTIVOS_DE_FASE.VOLVER };
  }
  const anterior = estado.historial.at(-1);
  if (!anterior) {
    return estado;
  }
  return {
    ...anterior,
    motivo: MOTIVOS_DE_FASE.VOLVER,
    preguntasHechas: estado.preguntasHechas,
    desde: null,
    historial: estado.historial.slice(0, -1),
  };
}

/**
 * @param {EstadoOcupacion} estado
 * @returns {EstadoOcupacion}
 */
function fallo(estado) {
  return estado.fase === FASES.CLASIFICANDO ? deshacerClasificacion(estado) : estado;
}

/**
 * @template {keyof DatosDeLosEventos} Tipo
 * @param {EstadoOcupacion} estado
 * @param {EventoDe<Tipo>} evento
 * @returns {EstadoOcupacion}
 */
export function avanzar(estado, evento) {
  if (!Object.hasOwn(TRANSICIONES, evento.tipo)) {
    return estado;
  }
  return TRANSICIONES[evento.tipo](estado, evento);
}
