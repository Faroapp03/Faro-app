import { numeroEscrito } from './cifras.js';
import { brecha } from './diapositivas-brecha.js';
import { diapositivaDeEvolucion } from './diapositivas-evolucion.js';
import { empresas, exposicion, uso } from './diapositivas-ia.js';
import { CIEN, euros, explicacionDelEmpleo, pct, pct0, pilaDeContratos, seccionDe, t } from './diapositivas-piezas.js';
import { barraApilada, barras, barrasDivergentes, columnas, tiraDeMeses } from './graficos-diapositiva.js';
import { miles, millones, nombreDelGrupo, variacionEscrita } from './trabajo.js';

/**
 * @import { DatosGlobales } from './datos.js'
 * @import { Contratacion, Estudios, EstudiosOcupados, GrupoDeEmpleo, ResumenTrabajo } from './trabajo.js'
 * @import { ResumenCursos } from './cursos.js'
 * @import { Parte } from '../textos.js'
 * @import { Diapositiva, Prueba } from './diapositivas-piezas.js'
 */

/** @param {string} mes */
const mesEscrito = (mes) => mes.split('-').reverse().join('/');

/** @param {GrupoDeEmpleo[]} grupos @param {Parte} fuente @returns {Prueba} */
function pruebaDeLosGrupos(grupos, fuente) {
  const porTamano = [...grupos].sort((a, b) => b.personas - a.personas);
  return {
    titulo: t('empleo.tres.titulo'),
    grafico: barras(
      porTamano.map(({ codigo, personas }) => ({ etiqueta: nombreDelGrupo(codigo), valor: personas })),
      (valor) => t('empleo.personas', { cifra: miles(valor) }),
    ),
    lectura: t('empleo.tres.lectura'),
    fuente,
  };
}

/** @param {EstudiosOcupados} estudios @returns {Prueba} */
function pruebaDeLosEstudios(estudios) {
  return {
    titulo: t('empleo.estudios.titulo', { universitarios: numeroEscrito(estudios.universitarios, 0) }),
    grafico: barraApilada(
      [
        { etiqueta: t('empleo.estudios.obligatoria'), valor: estudios.obligatoria, tono: 'nivel-2' },
        { etiqueta: t('empleo.estudios.bachillerato'), valor: estudios.bachillerato, tono: 'nivel-3' },
        { etiqueta: t('empleo.estudios.fp'), valor: estudios.fp, tono: 'nivel-4' },
        { etiqueta: t('empleo.estudios.universitarios'), valor: estudios.universitarios, tono: 'nivel-5' },
      ],
      pct0,
    ),
    lectura: t('empleo.estudios.lectura'),
    fuente: t('fuente.censo'),
  };
}

/** @param {ResumenTrabajo} trabajo @returns {Diapositiva} */
function empleo({ empleo: e, estudiosOcupados: estudios }) {
  const porCambio = [...e.grupos].sort((a, b) => b.variacion - a.variacion);
  const [anio = '', trimestre = ''] = e.periodo.split('T');
  const fuente = t('fuente.epa', { anio, trimestre });
  return {
    id: 'empleo',
    tema: t('empleo.tema'),
    respuesta: t(`empleo.respuesta.${e.variacion < 0 ? 'baja' : 'sube'}`, {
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
    pruebas: [pruebaDeLosGrupos(e.grupos, fuente), pruebaDeLosEstudios(estudios)],
  };
}

/** @param {Contratacion} c @param {Parte} fuente @returns {Prueba[]} */
function pruebasDeLaContratacion(c, fuente) {
  return [
    {
      titulo: t('contratacion.personas.titulo'),
      grafico: barras(
        [
          { etiqueta: t('contratacion.contratos'), valor: c.contratos },
          { etiqueta: t('contratacion.personas'), valor: c.personas, tono: 'gris' },
        ],
        (valor) => `${millones(valor)}\u00a0M`,
      ),
      lectura: t('contratacion.personas.lectura', { porPersona: numeroEscrito(c.porPersona) }),
      fuente,
    },
    {
      titulo: t('contratacion.duracion.titulo', { dias: c.diasTemporales }),
      grafico: tiraDeMeses(c.diasTemporales, { rotulo: t('contratacion.duracion.rotulo') }),
      lectura: t('contratacion.duracion.lectura'),
      fuente,
    },
  ];
}

/** @param {ResumenTrabajo} trabajo @returns {Diapositiva} */
function contratacion({ contratacion: c }) {
  const [desde = '', hasta = ''] = c.periodo.split('/').map(mesEscrito);
  const fuente = t('fuente.observatori', { desde, hasta });
  const temporales = CIEN - c.indefinidos;
  return {
    id: 'contratacion',
    tema: t('contratacion.tema'),
    respuesta: t(`contratacion.respuesta.${temporales > c.indefinidos ? 'temporales' : 'indefinidos'}`, {
      millones: millones(c.contratos),
      indefinidos: numeroEscrito(c.indefinidos),
    }),
    explicacion: t('contratacion.explicacion', {
      indefinidos: numeroEscrito(c.indefinidos),
      dias: c.diasTemporales,
      porPersona: numeroEscrito(c.porPersona),
    }),
    principal: { titulo: t('contratacion.principal'), grafico: pilaDeContratos(c.indefinidos, temporales, c.parcial) },
    fuente,
    pruebas: pruebasDeLaContratacion(c, fuente),
  };
}

/**
 * @param {Estudios} s
 * @param {Parte} fuente
 * @returns {Prueba[]}
 */
function pruebasDelSalario(s, fuente) {
  const joven = s.edades[0];
  const porGrupo = [...s.grupos].sort((a, b) => b.euros - a.euros);
  const alto = porGrupo[0];
  const bajo = porGrupo.at(-1);
  if (!joven || !alto || !bajo) {
    throw new Error('Faltan los salarios de Cataluña por estudios, edad o grupo');
  }
  return [
    {
      titulo: t('salarios.edad.titulo'),
      grafico: columnas(
        s.edades.map(({ id, euros: e }) => ({ etiqueta: t(`salarios.edad.${id}`), valor: e })),
        euros,
      ),
      lectura: t('salarios.edad.lectura', { joven: euros(joven.euros), media: euros(s.media) }),
      fuente,
    },
    {
      titulo: t('salarios.grupo.titulo', { alto: euros(alto.euros), bajo: euros(bajo.euros) }),
      grafico: barras(
        porGrupo.map(({ codigo, euros: e }) => ({ etiqueta: nombreDelGrupo(codigo), valor: e })),
        euros,
      ),
      lectura: t('salarios.grupo.lectura'),
      fuente,
    },
  ];
}

/** @param {ResumenTrabajo} trabajo @returns {Diapositiva} */
function salarios({ estudios: s }) {
  const fuente = t('fuente.ees', { anio: s.anio });
  const primero = s.niveles[0];
  const ultimoNivel = s.niveles.at(-1);
  const creciente = s.niveles.every(({ euros: e }, i) => i === 0 || e > (s.niveles[i - 1]?.euros ?? 0));
  if (!primero || !ultimoNivel) {
    throw new Error('Faltan los salarios de Cataluña por estudios, edad o grupo');
  }
  const pruebas = pruebasDelSalario(s, fuente);
  return {
    id: 'salarios',
    tema: t('salarios.tema'),
    respuesta: t(`salarios.respuesta${creciente ? '' : '.neutra'}`, { media: euros(s.media) }),
    explicacion: t('salarios.explicacion', { veces: numeroEscrito(ultimoNivel.euros / primero.euros) }),
    principal: {
      titulo: t('salarios.estudios'),
      grafico: columnas(
        s.niveles.map(({ id, euros: e }) => ({ etiqueta: t(`salarios.nivel.${id}`), valor: e })),
        euros,
        t('salarios.estudios'),
      ),
    },
    fuente,
    pruebas,
  };
}

/** @param {ResumenTrabajo} trabajo @returns {Diapositiva} */
function evolucion(trabajo) {
  return diapositivaDeEvolucion(trabajo);
}

/**
 * @param {DatosGlobales} datos
 * @param {ResumenTrabajo} trabajo
 * @param {ResumenCursos | null} cursos
 */
export function diapositivasDelDossier(datos, trabajo, cursos) {
  const todas = [
    empleo(trabajo),
    contratacion(trabajo),
    salarios(trabajo),
    evolucion(trabajo),
    empresas(datos),
    uso(datos, cursos),
    exposicion(trabajo),
    brecha(datos, trabajo),
  ].filter(/** @returns {d is Diapositiva} */ (d) => d !== null);
  return {
    secciones: todas.map(seccionDe),
    ids: todas.map(({ id }) => id),
  };
}
