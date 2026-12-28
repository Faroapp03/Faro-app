import { conVersiones, IDIOMAS, traducible } from '../textos.js';
import {
  aniosNoComparables,
  CODIGO_DE_ESPANA,
  CODIGO_DE_LA_UE,
  CODIGO_PROPIO,
  cifraDelAnio,
  comparar,
  ORDEN_DE_LOS_TERRITORIOS,
  serieComparable,
} from './capitulos.js';
import { numeroEscrito } from './cifras.js';
import { territorioPorCodigo } from './datos.js';
import { barras, grafico } from './dibujo.js';

export { anioDeLaComparacion, cifraDelAnio } from './capitulos.js';

/**
 * @import { DatosGlobales } from './datos.js'
 * @import { Parte } from '../textos.js'
 * @import { Papel, FilaDeBarra, Serie, FilaAnual } from './dibujo.js'
 */

export const CON_LA_UE = Object.freeze([...ORDEN_DE_LOS_TERRITORIOS, CODIGO_DE_LA_UE]);

/** @param {string} codigo @returns {Papel} */
export function papelDe(codigo) {
  if (codigo === CODIGO_PROPIO) {
    return 'cat';
  }
  if (codigo === CODIGO_DE_LA_UE) {
    return 'ue';
  }
  return codigo === CODIGO_DE_ESPANA ? 'esp' : 'resto';
}

/**
 * @param {DatosGlobales} datos
 * @param {string} codigo
 * @returns {Parte}
 */
export function nombreCorto(datos, codigo) {
  if (codigo === CODIGO_DE_LA_UE) {
    return traducible('datos-globales.nombre.ue');
  }
  const territorio = territorioPorCodigo(datos, codigo);
  return territorio ? conVersiones(territorio.nombre) : codigo;
}

/**
 * @param {DatosGlobales} datos
 * @param {string} codigo
 * @returns {Parte}
 */
export function nombreLargo(datos, codigo) {
  if (codigo === CODIGO_DE_ESPANA) {
    return traducible('datos-globales.nombre.espana');
  }
  if (codigo === CODIGO_DE_LA_UE) {
    return traducible('datos-globales.nombre.ue-media');
  }
  return nombreCorto(datos, codigo);
}

/** @param {string} codigo @returns {Parte | null} */
export function detalleDe(codigo) {
  return codigo === CODIGO_DE_ESPANA ? traducible('datos-globales.nombre.con-cataluna') : null;
}

/** @param {number} cifra */
export function entero(cifra) {
  return numeroEscrito(cifra, 0);
}

/**
 * @param {DatosGlobales} datos
 * @param {readonly string[]} codigos
 * @returns {Parte}
 */
export function listaDeNombres(datos, codigos) {
  /** @type {Partial<Record<import('../textos.js').Idioma, string>>} */
  const versiones = {};
  for (const idioma of IDIOMAS) {
    const nombres = codigos.map((codigo) => {
      if (codigo === CODIGO_DE_LA_UE) {
        return 'UE-27';
      }
      return territorioPorCodigo(datos, codigo)?.nombre[idioma] ?? codigo;
    });
    versiones[idioma] = new Intl.ListFormat(idioma, { type: 'conjunction' }).format(nombres);
  }
  return conVersiones(versiones);
}

/**
 * @param {DatosGlobales} datos
 * @param {{ id: string, anio: number, orden?: readonly string[] }} barras
 * @returns {{ filas: (FilaDeBarra & { codigo: string })[], sinCifra: string[] }}
 */
export function filasDeBarras(datos, { id, anio, orden }) {
  const conCifra = ORDEN_DE_LOS_TERRITORIOS.flatMap((codigo) => {
    const valor = cifraDelAnio(datos, codigo, id, anio);
    return valor === null ? [] : [{ codigo, valor }];
  });
  const posicion = (/** @type {string} */ codigo) => orden?.indexOf(codigo) ?? -1;
  const ordenadas = orden
    ? [...conCifra].sort((a, b) => posicion(a.codigo) - posicion(b.codigo))
    : [...conCifra].sort((a, b) => b.valor - a.valor);
  return {
    filas: ordenadas.map(({ codigo, valor }) => ({
      codigo,
      papel: papelDe(codigo),
      nombre: nombreCorto(datos, codigo),
      detalle: detalleDe(codigo),
      valor,
    })),
    sinCifra: ORDEN_DE_LOS_TERRITORIOS.filter((codigo) => !conCifra.some((fila) => fila.codigo === codigo)),
  };
}

/**
 * @param {DatosGlobales} datos
 * @param {string} id
 * @param {number} anio
 * @returns {{ valor: number, rotulo: Parte } | null}
 */
export function referenciaDeLaUe(datos, id, anio) {
  const valor = cifraDelAnio(datos, CODIGO_DE_LA_UE, id, anio);
  return valor === null
    ? null
    : { valor, rotulo: traducible('datos-globales.media-ue', { cifra: numeroEscrito(valor) }) };
}

/**
 * @param {DatosGlobales} datos
 * @param {{ codigo: string, valor: number }[]} filas
 * @param {{ valor: number } | null} referencia
 * @param {number} [decimales]
 * @returns {Parte[]}
 */
export function alternativaDeBarras(datos, filas, referencia, decimales = 1) {
  return [
    ...filas.map(({ codigo, valor }) =>
      traducible('datos-globales.alternativa.cifra', {
        territorio: nombreLargo(datos, codigo),
        cifra: numeroEscrito(valor, decimales),
      }),
    ),
    ...(referencia
      ? [traducible('datos-globales.alternativa.media', { cifra: numeroEscrito(referencia.valor, decimales) })]
      : []),
  ];
}

/**
 * @param {DatosGlobales} datos
 * @param {string} id
 * @returns {{ series: (Serie & { codigo: string })[], anios: number[] }}
 */
export function seriesDeLineas(datos, id) {
  const series = CON_LA_UE.flatMap((codigo) => {
    const puntos = serieComparable(datos, codigo, id).map(({ anio, valor }) => ({ anio, valor }));
    return puntos.length
      ? [
          {
            codigo,
            papel: papelDe(codigo),
            nombre: nombreCorto(datos, codigo),
            puntos,
            ocultos: aniosNoComparables(datos, codigo, id),
            protagonista: false,
          },
        ]
      : [];
  });
  const anios = [...new Set(series.flatMap(({ puntos }) => puntos.map(({ anio }) => anio)))].sort((a, b) => a - b);
  return { series, anios };
}

/**
 * @param {DatosGlobales} datos
 * @param {(Serie & { codigo: string })[]} series
 * @returns {FilaAnual[]}
 */
export function filasAnuales(datos, series) {
  return series.map(({ codigo, papel, puntos }) => ({
    papel,
    nombre: nombreLargo(datos, codigo),
    valores: new Map(puntos.map(({ anio, valor }) => [anio, valor])),
  }));
}

/**
 * @param {DatosGlobales} datos
 * @param {(Serie & { codigo: string })[]} series
 * @returns {Parte[]}
 */
export function alternativaDeLineas(datos, series) {
  return series.map(({ codigo, puntos }) =>
    traducible('datos-globales.alternativa.cifra', {
      territorio: nombreLargo(datos, codigo),
      cifra: puntos.map(({ anio, valor }) => `${anio}, ${numeroEscrito(valor)}`).join('; '),
    }),
  );
}

/**
 * @param {DatosGlobales} datos
 * @param {string} id
 * @param {number} [desde]
 * @returns {Parte[]}
 */
export function noComparables(datos, id, desde = Number.NEGATIVE_INFINITY) {
  const conCifraEn = (/** @type {number} */ anio) =>
    CON_LA_UE.filter((codigo) =>
      territorioPorCodigo(datos, codigo)?.valores.some((v) => v.indicador === id && v.anio === anio),
    );
  /** @type {Map<number, string[]>} */
  const porAnio = new Map();
  for (const codigo of CON_LA_UE) {
    for (const anio of aniosNoComparables(datos, codigo, id).filter((candidato) => candidato >= desde)) {
      porAnio.set(anio, [...(porAnio.get(anio) ?? []), codigo]);
    }
  }
  return [...porAnio]
    .sort(([a], [b]) => a - b)
    .map(([anio, codigos]) =>
      codigos.length >= conCifraEn(anio).length
        ? traducible('datos-globales.no-comparable.todos', { anio })
        : traducible('datos-globales.no-comparable.algunos', { anio, territorios: listaDeNombres(datos, codigos) }),
    );
}

/**
 * @param {...Parte} partes
 * @returns {Parte}
 */
export function juntas(...partes) {
  const [primera = '', ...resto] = partes;
  return resto.reduce((todas, parte) => traducible('datos-globales.dos-frases', { a: todas, b: parte }), primera);
}

/**
 * @param {Parte[]} partes
 * @returns {Parte}
 */
export function conPuntoYComa(partes) {
  const [primera = '', ...resto] = partes;
  return resto.reduce((todas, parte) => traducible('datos-globales.punto-y-coma', { a: todas, b: parte }), primera);
}

/**
 * @param {Parte[]} fuera
 * @returns {Parte[]}
 */
export function notaDeNoComparables(fuera) {
  return fuera.length ? [traducible('datos-globales.no-comparable.nota', { lista: conPuntoYComa(fuera) })] : [];
}

/**
 * @param {DatosGlobales} datos
 * @param {string[]} codigos
 * @param {number} anio
 * @returns {Parte[]}
 */
export function notaSinCifra(datos, codigos, anio) {
  return codigos.length
    ? [traducible('datos-globales.sin-cifra.nota', { territorios: listaDeNombres(datos, codigos), anio })]
    : [];
}

/**
 * @param {'espana' | 'ue'} referencia
 * @param {number} propia
 * @param {number} otra
 * @returns {Parte}
 */
export function tituloFrenteA(referencia, propia, otra) {
  return traducible(`datos-globales.lectura.${referencia}.${comparar(propia, otra)}`);
}

/**
 * @param {DatosGlobales} datos
 * @param {{ id: string, anio: number, escala: { maximo: number, paso: number }, orden?: readonly string[] }} panel
 */
export function panelDeBarras(datos, { id, anio, escala, orden }) {
  const { filas, sinCifra } = filasDeBarras(datos, orden ? { id, anio, orden } : { id, anio });
  const referencia = referenciaDeLaUe(datos, id, anio);
  const dibujo = grafico(barras({ filas, escala, referencia, opinion: false, decimales: 1 }));
  return { filas, sinCifra, referencia, nodo: dibujo.nodo, alternativa: alternativaDeBarras(datos, filas, referencia) };
}
