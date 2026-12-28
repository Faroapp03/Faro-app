import { camposDe, listaDe, textoDe } from '../json.js';
import { MAX_OCUPACION_PERSONA as MAX_LETRAS_OCUPACION_PERSONA } from '../protocolo-web.js';
import { enIdioma, idiomaActual } from '../textos.js';
import { MOTIVOS_DE_FALLO } from './api/errores.js';
import { ORIGENES } from './flujo-ocupacion.js';
import { recortarEnPalabras } from './formato.js';

/** @import { Idioma, LiteralEnIdioma, Traducible } from '../textos.js' */
/** @import { Ocupacion, Tarea } from './estado.js' */
/** @import { TareaEntrada } from '../../../src/dominio/tipos-entrada.ts' */

/**
 * @type {Idioma}
 */
export const IDIOMA_DEL_MOTOR = 'es';

const GRUPO_CON_FICHA = /^\d{4}$/;

const SEPARADOR_DE_ORIGEN = ':';

export { MAX_OCUPACION_PERSONA as MAX_LETRAS_OCUPACION_PERSONA } from '../protocolo-web.js';

/**
 * @typedef {unknown} JsonDeLaApi
 * @typedef {Readonly<Record<string, unknown>>} CuerpoDeLaApi
 * @typedef {{ sinTareasOit: boolean, referenciasSubgrupo: boolean, sinReferencias: boolean }} MarcasDelGrupo
 * @typedef {{ esco: string, titulo: string }} OcupacionEsco
 * @typedef {MarcasDelGrupo & {
 *   isco08: string, titulo: string, cita: string, ocupaciones: OcupacionEsco[] }} GrupoClasificado
 * @typedef {{ texto: string, isco08: string[] }} OpcionDePregunta
 * @typedef {{ texto: string | Traducible, opciones: OpcionDePregunta[] | null, idioma: Idioma }} Pregunta
 * @typedef {{ esco: string | null, titulo: string, isco08: string, tituloIsco: string }} Candidata
 * @typedef {{ id: string, corto: string | null, texto_es: string | null, texto_en: string, nota: number }} TareaOficial
 * @typedef {{ tipo: string, texto: string }} Aviso
 * @typedef {MarcasDelGrupo & {
 *   isco08: string, titulo: string, tareas: TareaOficial[], ocupaciones: OcupacionEsco[] }} FichaDeGrupo
 * @typedef {{ codigo: string, titulo: string, ocupaciones: number }} GrupoHijo
 * @typedef {{ castellano: string, traduccion: string | null | undefined, origen: string | null }} ParDeTraduccion
 */
/**
 * @typedef {Object} Clasificacion
 * @property {Idioma} idioma
 * @property {Aviso[]} avisos
 * @property {string} decision
 * @property {GrupoClasificado[]} grupos
 * @property {Pregunta | null} pregunta
 * @property {Candidata[]} candidatas
 */
/**
 * @typedef {{ isco08: string, ocupacionEsco?: string, isco08Secundario?: string }} CuerpoDeOcupacion
 * @typedef {{ ocupacion: Ocupacion, fecha: string, tareas: TareaEntrada[], sinIa?: boolean }} EntradaDelInforme
 * @typedef {{ ocupacionPersona?: string, grupoPropuestoPorIa?: boolean, sinIa?: boolean, fecha: string,
 *   tareas: TareaEntrada[] }} DatosDelInforme
 * @typedef {CuerpoDeOcupacion & DatosDelInforme} CuerpoDelInforme
 * @typedef {{ idioma?: Idioma }} OpcionesDeIdioma
 */

/** @param {unknown} valor @returns {string | null} */
function textoONulo(valor) {
  return typeof valor === 'string' ? valor : null;
}

/**
 * @param {CuerpoDeLaApi} grupo
 * @returns {MarcasDelGrupo}
 */
function leerMarcas(grupo) {
  return {
    sinTareasOit: Boolean(grupo.sinTareasOit),
    referenciasSubgrupo: Boolean(grupo.referenciasSubgrupo),
    sinReferencias: Boolean(grupo.sinReferencias),
  };
}

/**
 * @param {JsonDeLaApi} leida
 * @returns {OcupacionEsco}
 */
function leerOcupacion(leida) {
  const ocupacion = camposDe(leida);
  return { esco: textoDe(ocupacion.esco), titulo: textoDe(ocupacion.titulo) };
}

/**
 * @param {JsonDeLaApi} leida
 * @returns {TareaOficial | null}
 */
function leerTareaOficial(leida) {
  const tarea = camposDe(leida);
  const { nota } = tarea;
  if (typeof nota !== 'number' || !Number.isFinite(nota)) {
    return null;
  }
  return {
    id: textoDe(tarea.id),
    corto: textoONulo(tarea.corto),
    texto_es: textoONulo(tarea.texto_es),
    texto_en: textoDe(tarea.texto_en),
    nota,
  };
}

/**
 * @param {JsonDeLaApi} avisos
 * @returns {Aviso[]}
 */
export function leerAvisos(avisos) {
  return listaDe(avisos)
    .map(camposDe)
    .map((aviso) => ({ tipo: textoDe(aviso.tipo), texto: textoDe(aviso.texto) }))
    .filter((aviso) => aviso.texto);
}

/**
 * @returns {Idioma}
 */
export function idiomaDeLasRespuestas() {
  return idiomaActual();
}

/**
 * @param {string} literal
 * @param {string} [idioma]
 * @returns {LiteralEnIdioma}
 */
export function textoDelMotor(literal, idioma = idiomaDeLasRespuestas()) {
  return enIdioma(literal, idioma);
}

/**
 * @template {object} Cuerpo
 * @param {Cuerpo} cuerpo
 * @param {OpcionesDeIdioma} [opciones]
 * @returns {Cuerpo & { idioma: Idioma }}
 */
function conIdioma(cuerpo, { idioma = idiomaActual() } = {}) {
  return { ...cuerpo, idioma };
}

/**
 * @param {JsonDeLaApi} datos
 * @returns {FichaDeGrupo}
 */
export function leerFichaDeGrupo(datos) {
  const ficha = camposDe(datos);
  return {
    isco08: textoDe(ficha.isco08),
    titulo: textoDe(ficha.titulo),
    tareas: listaDe(ficha.tareas)
      .map(leerTareaOficial)
      .filter((tarea) => tarea !== null),
    ocupaciones: listaDe(ficha.ocupaciones).map(leerOcupacion),
    ...leerMarcas(ficha),
  };
}

/**
 * @param {JsonDeLaApi} datos
 * @returns {GrupoHijo[]}
 */
export function leerGruposHijos(datos) {
  return listaDe(camposDe(datos).hijos)
    .map(camposDe)
    .map((hijo) => ({
      codigo: textoDe(hijo.isco08),
      titulo: textoDe(hijo.titulo),
      ocupaciones: Number(hijo.ocupaciones) || 0,
    }))
    .filter((hijo) => hijo.codigo && hijo.titulo);
}

/**
 * @param {string} ruta
 * @param {string} idioma
 * @returns {string}
 */
export function rutaEnIdioma(ruta, idioma) {
  if (idioma === IDIOMA_DEL_MOTOR) {
    return ruta;
  }
  return `${ruta}${ruta.includes('?') ? '&' : '?'}idioma=${encodeURIComponent(idioma)}`;
}

/**
 * @param {string} isco08
 * @returns {string | null}
 */
export function origenDeGrupo(isco08) {
  return GRUPO_CON_FICHA.test(isco08) ? `grupo${SEPARADOR_DE_ORIGEN}${isco08}` : null;
}
/** @param {string} padre @returns {string} */
function origenDeHijos(padre) {
  return `hijos${SEPARADOR_DE_ORIGEN}${padre}`;
}

/**
 * @param {string} origen
 * @returns {{ tipo: string, codigo: string }}
 */
export function leerOrigen(origen) {
  const [tipo, codigo = ''] = /** @type {[string, ...string[]]} */ (origen.split(SEPARADOR_DE_ORIGEN));
  return { tipo, codigo };
}

/**
 * @param {JsonDeLaApi} objeto
 * @param {string} campo
 * @param {string} idioma
 * @returns {string | null | undefined}
 */
function traduccionDe(objeto, campo, idioma) {
  if (idioma === IDIOMA_DEL_MOTOR) {
    return undefined;
  }
  const traduccion = camposDe(objeto)[`${campo}_${idioma}`];
  if (typeof traduccion === 'string') {
    return traduccion;
  }
  return traduccion === null ? null : undefined;
}

/**
 * @param {unknown} castellano
 * @param {string | null | undefined} traduccion
 * @param {string | null} origen
 * @returns {ParDeTraduccion}
 */
function par(castellano, traduccion, origen) {
  return { castellano: textoDe(castellano), traduccion, origen };
}

/**
 * @param {JsonDeLaApi} ocupaciones
 * @param {string | null} origen
 * @param {string} idioma
 * @returns {ParDeTraduccion[]}
 */
function titulosDe(ocupaciones, origen, idioma) {
  return listaDe(ocupaciones).map((ocupacion) =>
    par(camposDe(ocupacion).titulo, traduccionDe(ocupacion, 'titulo', idioma), origen),
  );
}

/**
 * @param {JsonDeLaApi} datos
 * @param {string} idioma
 * @returns {ParDeTraduccion[]}
 */
export function traduccionesDeFicha(datos, idioma) {
  const ficha = camposDe(datos);
  const origen = origenDeGrupo(textoDe(ficha.isco08));
  const deTareas = listaDe(ficha.tareas).flatMap((leida) => {
    const tarea = camposDe(leida);
    return [
      par(tarea.corto, traduccionDe(tarea, 'corto', idioma), origen),
      par(tarea.texto_es, traduccionDe(tarea, 'texto', idioma), origen),
    ];
  });
  const titulo = par(ficha.titulo, traduccionDe(ficha, 'titulo', idioma), origen);
  return [titulo, ...deTareas, ...titulosDe(ficha.ocupaciones, origen, idioma)];
}

/**
 * @param {JsonDeLaApi} datos
 * @param {string} padre
 * @param {string} idioma
 * @returns {ParDeTraduccion[]}
 */
export function traduccionesDeHijos(datos, padre, idioma) {
  const origen = origenDeHijos(padre);
  const nivel = camposDe(datos);
  return [nivel.padre, ...listaDe(nivel.hijos)]
    .filter(Boolean)
    .map((grupo) => par(camposDe(grupo).titulo, traduccionDe(grupo, 'titulo', idioma), origen));
}

/**
 * @param {Pick<Ocupacion, 'isco08' | 'esco'>} ocupacion
 * @returns {CuerpoDeOcupacion}
 */
export function cuerpoDeOcupacionPrincipal({ isco08, esco }) {
  return esco ? { isco08, ocupacionEsco: esco } : { isco08 };
}

/**
 * @param {Pick<Ocupacion, 'isco08' | 'esco' | 'isco08Secundario'>} ocupacion
 * @returns {CuerpoDeOcupacion}
 */
export function cuerpoDeOcupacion(ocupacion) {
  const cuerpo = cuerpoDeOcupacionPrincipal(ocupacion);
  if (ocupacion.isco08Secundario) {
    cuerpo.isco08Secundario = ocupacion.isco08Secundario;
  }
  return cuerpo;
}

/**
 * @param {Pick<Ocupacion, 'origen'>} ocupacion
 * @param {Tarea[]} tareas
 * @returns {boolean}
 */
export function hechoSinAporteInferido(ocupacion, tareas) {
  if (ocupacion.origen === ORIGENES.IA) {
    return false;
  }
  /** @param {Tarea} tarea */
  const sinAporteInferido = (tarea) => {
    if (tarea.estimacion) {
      return false;
    }
    if (tarea.marcada) {
      return true;
    }
    const motivo = tarea.sinEstimacion?.motivo;
    return !tarea.oficial && motivo !== undefined && MOTIVOS_DE_FALLO[motivo].sinAporteInferido;
  };
  return tareas.every(sinAporteInferido);
}

/**
 * @param {EntradaDelInforme} entrada
 * @param {OpcionesDeIdioma} [opciones]
 * @returns {CuerpoDelInforme & { idioma: Idioma }}
 */
export function cuerpoDelInforme({ ocupacion, fecha, tareas, sinIa }, opciones) {
  /** @type {Omit<CuerpoDelInforme, 'fecha' | 'tareas'>} */
  const cuerpo = cuerpoDeOcupacion(ocupacion);
  const palabra = recortarEnPalabras(textoDe(ocupacion.palabra).trim(), MAX_LETRAS_OCUPACION_PERSONA);
  if (palabra) {
    cuerpo.ocupacionPersona = palabra;
  }
  if (ocupacion.origen === ORIGENES.IA) {
    cuerpo.grupoPropuestoPorIa = true;
  }
  if (sinIa) {
    cuerpo.sinIa = true;
  }
  return conIdioma({ ...cuerpo, fecha, tareas }, opciones);
}
