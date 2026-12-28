import { textoDe } from '../json.js';
import { pedir } from './api/transporte.js';
import { apuntarTraducciones, origenesSinTraduccion } from './datos-traducidos.js';
import { unaVez } from './memoria-llamadas.js';
import {
  cuerpoDelInforme,
  IDIOMA_DEL_MOTOR,
  idiomaDeLasRespuestas,
  leerAvisos,
  leerFichaDeGrupo,
  leerGruposHijos,
  leerOrigen,
  rutaEnIdioma,
  traduccionesDeFicha,
  traduccionesDeHijos,
} from './traduccion-api.js';

/** @import { Idioma } from '../textos.js' */
/**
 * @import {
 *   Aviso,
 *   EntradaDelInforme,
 *   FichaDeGrupo,
 *   GrupoHijo,
 *   JsonDeLaApi,
 *   ParDeTraduccion,
 * } from './traduccion-api.js'
 */

export const RUTAS = Object.freeze({
  informe: '/informe?formato=breve&reloj=dispositivo',
});

/**
 * @template Lectura
 * @typedef {Object} LecturaDeGrupos
 * @property {(datos: JsonDeLaApi) => Lectura} leer
 * @property {(datos: JsonDeLaApi, idioma: Idioma) => ParDeTraduccion[]} traducciones
 */

/**
 * @param {EntradaDelInforme} entrada
 * @param {Idioma} idioma
 * @returns {Promise<{ html: string, avisos: Aviso[], informe?: unknown }>}
 */
export async function informeEnHtml(entrada, idioma) {
  const datos = await pedir(RUTAS.informe, cuerpoDelInforme(entrada, { idioma }));
  return {
    html: textoDe(datos.html),
    avisos: leerAvisos(datos.avisos),
    ...('informe' in datos ? { informe: datos.informe } : {}),
  };
}

/**
 * @template Lectura
 * @param {string} ruta
 * @param {LecturaDeGrupos<Lectura>} lectura
 * @returns {Promise<Lectura>}
 */
function leerEnIdioma(ruta, { leer, traducciones }) {
  const idioma = idiomaDeLasRespuestas();
  const enIdioma = rutaEnIdioma(ruta, idioma);
  return unaVez(enIdioma, async () => {
    const datos = await pedir(enIdioma);
    apuntarTraducciones(traducciones(datos, idioma), idioma);
    return leer(datos);
  });
}

/**
 * @param {string} isco08
 * @returns {Promise<FichaDeGrupo>}
 */
export function fichaDeGrupo(isco08) {
  return leerEnIdioma(`/grupos/${encodeURIComponent(isco08)}`, {
    leer: leerFichaDeGrupo,
    traducciones: traduccionesDeFicha,
  });
}

/**
 * @param {string} padre
 * @returns {Promise<GrupoHijo[]>}
 */
export function gruposHijos(padre) {
  return leerEnIdioma(`/grupos?padre=${encodeURIComponent(padre)}`, {
    leer: leerGruposHijos,
    traducciones: (datos, idioma) => traduccionesDeHijos(datos, padre, idioma),
  });
}

/**
 * @type {Record<string, (codigo: string) => Promise<unknown>>}
 */
const LECTURA_DE_ORIGEN = { grupo: fichaDeGrupo, hijos: gruposHijos };

/**
 * @returns {Promise<boolean>}
 */
export async function completarTraducciones() {
  const idioma = idiomaDeLasRespuestas();
  if (idioma === IDIOMA_DEL_MOTOR) {
    return false;
  }
  const lecturas = origenesSinTraduccion(idioma)
    .map((origen) => leerOrigen(origen))
    .flatMap(({ tipo, codigo }) => {
      const leer = LECTURA_DE_ORIGEN[tipo];
      return leer ? [{ leer, codigo }] : [];
    });
  await Promise.allSettled(lecturas.map(({ leer, codigo }) => leer(codigo)));
  return lecturas.length > 0;
}
