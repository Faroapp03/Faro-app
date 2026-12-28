import { numeroEscrito } from './cifras.js';
import { diapositivaDeEvolucion } from './diapositivas-evolucion.js';
import {
  CIEN,
  eurosUe,
  explicacionDelEmpleo,
  pct,
  pct0,
  pilaDeContratos,
  seccionDe,
  t,
  u,
} from './diapositivas-piezas.js';
import { brecha } from './diapositivas-ue-brecha.js';
import { empresas, exposicion, uso } from './diapositivas-ue-ia.js';
import {
  barraApilada,
  barras,
  barrasDivergentes,
  columnas,
  DIAS_POR_ANIO,
  MESES_POR_ANIO,
  tiraDeMeses,
} from './graficos-diapositiva.js';
import { millones, nombreDelGrupo, variacionEscrita } from './trabajo.js';

/**
 * @import { DatosGlobales } from './datos.js'
 * @import { ResumenCursos } from './cursos.js'
 * @import { Parte } from '../textos.js'
 * @import { Diapositiva, Prueba } from './diapositivas-piezas.js'
 * @import { Paro, Personas, TasaDeEmpleo } from './trabajo.js'
 * @typedef {{codigo: string, nivel: number, es: string, ca: string}} OcupacionUe
 * @typedef {{
 *   empleo: {anio: number, personas: number, variacion: number, grupos: {codigo: string, personas: number,
 *     variacion: number}[], estudios: {obligatoria: number, bachillerato: number, fp: number, superiores: number}},
 *   contratacion: {asalariados: number, temporales: number, parcial: number, edades: {id: string,
 *     temporales: number}[], menosDeUnAnio: number, medianaMeses: number},
 *   salarios: {anio: number, media: number, estudios: {bajos: number, medios: number, superiores: number},
 *     edades: {id: string, euros: number}[], grupos: {codigo: string, euros: number}[], mujeres: number,
 *     hombres: number, porGrupo: {codigo: string, mujeres: number}[]},
 *   paro: Paro,
 *   tasaDeEmpleo: TasaDeEmpleo,
 *   personas: Personas,
 *   ocupaciones: {total: number, destacadas: {codigo: string, es: string, ca: string, parte: number}[],
 *     indefinidos: number, indefinidosPorGrupo: {codigo: string, indefinidos: number}[]},
 *   exposicion: {grupos: {codigo: string, grupos: number, altos: number, niveles: number[],
 *     ocupaciones: OcupacionUe[]}[]},
 *   brecha: {empleoMujeres: number, empleoHombres: number, grupos: {codigo: string, mujeres: number}[]},
 * }} ResumenUe
 */

const UN_MILLON = 1e6;
const ALGO_MAS_DE_LA_MITAD = Object.freeze({ desde: 50, hasta: 55 });
const CASI_LA_MITAD = Object.freeze({ desde: 40, hasta: 50 });

/** @returns {ResumenUe | null} */
export function leerResumenUe() {
  const plantilla = /** @type {HTMLTemplateElement | null} */ (document.querySelector('template[data-resumen-ue]'));
  const texto = plantilla?.content?.textContent?.trim();
  return texto ? JSON.parse(texto) : null;
}

/** @param {ResumenUe['empleo']} e @param {Parte} fuente @returns {Prueba[]} */
function pruebasDelEmpleo(e, fuente) {
  const porTamano = [...e.grupos].sort((a, b) => b.personas - a.personas);
  return [
    {
      titulo: t('empleo.tres.titulo'),
      grafico: barras(
        porTamano.map(({ codigo, personas }) => ({ etiqueta: nombreDelGrupo(codigo), valor: personas })),
        (valor) => u('millones', { cifra: numeroEscrito(valor / UN_MILLON) }),
      ),
      lectura: t('empleo.tres.lectura'),
      fuente,
    },
    {
      titulo: u('empleo.estudios.titulo', { superiores: numeroEscrito(e.estudios.superiores, 0) }),
      grafico: barraApilada(
        [
          { etiqueta: t('empleo.estudios.obligatoria'), valor: e.estudios.obligatoria, tono: 'nivel-2' },
          { etiqueta: t('empleo.estudios.bachillerato'), valor: e.estudios.bachillerato, tono: 'nivel-3' },
          { etiqueta: t('empleo.estudios.fp'), valor: e.estudios.fp, tono: 'nivel-4' },
          { etiqueta: u('estudios.superiores'), valor: e.estudios.superiores, tono: 'nivel-5' },
        ],
        pct0,
      ),
      lectura: t('empleo.estudios.lectura'),
      fuente,
    },
  ];
}

/** @param {ResumenUe} r @returns {Diapositiva & {pregunta: Parte}} */
function empleo({ empleo: e }) {
  const porCambio = [...e.grupos].sort((a, b) => b.variacion - a.variacion);
  const fuente = t('fuente.eurostat');
  return {
    id: 'empleo',
    pregunta: u('empleo.pregunta'),
    tema: t('empleo.tema'),
    respuesta: t(`empleo.respuesta.${e.variacion >= 0 ? 'sube' : 'baja'}`, {
      millones: millones(e.personas),
      variacion: pct(Math.abs(e.variacion)),
    }),
    explicacion: explicacionDelEmpleo(porCambio),
    principal: {
      titulo: t('empleo.cambio'),
      grafico: barrasDivergentes(
        porCambio.map(({ codigo, variacion }) => ({ etiqueta: nombreDelGrupo(codigo), valor: variacion })),
        variacionEscrita,
        t('empleo.cambio'),
      ),
    },
    fuente,
    pruebas: pruebasDelEmpleo(e, fuente),
  };
}

/**
 * @param {ResumenUe['contratacion']} c
 * @param {number} jovenes
 * @param {Parte} fuente
 * @returns {Prueba[]}
 */
function pruebasDeLaContratacion(c, jovenes, fuente) {
  const meses = Math.round(c.medianaMeses);
  const casiLaMitad = jovenes >= CASI_LA_MITAD.desde && jovenes < CASI_LA_MITAD.hasta;
  return [
    {
      titulo: u(`contratacion.jovenes.titulo${casiLaMitad ? '' : '.cifra'}`, { cifra: numeroEscrito(jovenes, 0) }),
      grafico: barras(
        c.edades.map(({ id, temporales }) => ({ etiqueta: u(`edad.${id}`), valor: temporales })),
        pct,
        { maximo: CIEN },
      ),
      lectura: u('contratacion.jovenes.lectura'),
      fuente,
    },
    {
      titulo: u(`contratacion.duracion.titulo${meses < MESES_POR_ANIO ? '.meses' : ''}`, { meses }),
      grafico: tiraDeMeses(Math.round((c.medianaMeses * DIAS_POR_ANIO) / MESES_POR_ANIO), {
        rotulo: t('contratacion.duracion.rotulo'),
      }),
      lectura: u('contratacion.duracion.lectura'),
      fuente,
    },
  ];
}

/** @param {ResumenUe} r */
function contratacion({ contratacion: c }) {
  const fuente = t('fuente.eurostat');
  const jovenes = c.edades.find(({ id }) => id === '15-24')?.temporales ?? 0;
  const mitad = c.menosDeUnAnio >= ALGO_MAS_DE_LA_MITAD.desde && c.menosDeUnAnio < ALGO_MAS_DE_LA_MITAD.hasta;
  return {
    id: 'contratacion',
    tema: t('contratacion.tema'),
    respuesta: u('contratacion.respuesta', {
      millones: millones(c.asalariados),
      indefinidos: numeroEscrito(CIEN - c.temporales),
    }),
    explicacion: u(`contratacion.explicacion${mitad ? '' : '.cifra'}`, {
      cifra: numeroEscrito(c.menosDeUnAnio, 0),
      jovenes: numeroEscrito(jovenes, 0),
    }),
    principal: {
      titulo: u('contratacion.principal'),
      grafico: pilaDeContratos(CIEN - c.temporales, c.temporales, c.parcial),
    },
    fuente,
    pruebas: pruebasDeLaContratacion(c, jovenes, fuente),
  };
}

/** @param {ResumenUe['salarios']} s @param {Parte} fuente @returns {Prueba[]} */
function pruebasDelSalario(s, fuente) {
  const porGrupo = [...s.grupos].sort((a, b) => b.euros - a.euros);
  const alto = porGrupo[0];
  const bajo = porGrupo.at(-1);
  const joven = s.edades[0];
  return [
    {
      titulo: t('salarios.edad.titulo'),
      grafico: columnas(
        s.edades.map(({ id, euros: e }) => ({ etiqueta: u(`salarios.edad.${id}`), valor: e })),
        eurosUe,
      ),
      lectura: u('salarios.edad.lectura', { joven: eurosUe(joven?.euros ?? 0), media: eurosUe(s.media) }),
      fuente,
    },
    {
      titulo: t('salarios.grupo.titulo', { alto: eurosUe(alto?.euros ?? 0), bajo: eurosUe(bajo?.euros ?? 0) }),
      grafico: barras(
        porGrupo.map(({ codigo, euros: e }) => ({ etiqueta: nombreDelGrupo(codigo), valor: e })),
        eurosUe,
      ),
      lectura: t('salarios.grupo.lectura'),
      fuente,
    },
  ];
}

/** @param {ResumenUe} r */
function salarios({ salarios: s }) {
  const fuente = t('fuente.eurostat');
  const sube = s.estudios.superiores > s.estudios.medios && s.estudios.medios > s.estudios.bajos;
  return {
    id: 'salarios',
    tema: t('salarios.tema'),
    respuesta: t(`salarios.respuesta${sube ? '' : '.neutra'}`, { media: eurosUe(s.media) }),
    explicacion: u('salarios.explicacion', { veces: numeroEscrito(s.estudios.superiores / s.estudios.bajos) }),
    principal: {
      titulo: t('salarios.estudios'),
      grafico: columnas(
        [
          { etiqueta: t('empleo.estudios.obligatoria'), valor: s.estudios.bajos, tono: 'nivel-2' },
          { etiqueta: t('salarios.nivel.secundaria-segunda'), valor: s.estudios.medios, tono: 'nivel-3' },
          { etiqueta: u('estudios.superiores'), valor: s.estudios.superiores, tono: 'nivel-5' },
        ],
        eurosUe,
        t('salarios.estudios'),
      ),
    },
    fuente,
    pruebas: pruebasDelSalario(s, fuente),
  };
}

/** @param {ResumenUe} r */
function evolucion(r) {
  return diapositivaDeEvolucion(r);
}

/**
 * @param {DatosGlobales} datos
 * @param {ResumenUe} resumen
 * @param {ResumenCursos | null} cursos
 */
export function diapositivasDeLaUe(datos, resumen, cursos) {
  const todas = [
    empleo(resumen),
    contratacion(resumen),
    salarios(resumen),
    evolucion(resumen),
    empresas(datos),
    uso(datos, cursos),
    exposicion(resumen),
    brecha(datos, resumen),
  ].filter((d) => d !== null);
  return {
    secciones: todas.map((d) => seccionDe(/** @type {Diapositiva} */ (d))),
    ids: todas.map((d) => /** @type {Diapositiva} */ (d).id),
  };
}
