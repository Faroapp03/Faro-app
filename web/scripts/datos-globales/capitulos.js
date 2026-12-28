import { resta, veces } from './cifras.js';
import { serieDe, territorioPorCodigo, valorDe } from './datos.js';

/**
 * @import { DatosGlobales, Valor } from './datos.js'
 * @typedef {'mas' | 'parecido' | 'menos'} Comparacion
 */

export const CODIGO_PROPIO = 'ES51';
export const CODIGO_DE_ESPANA = 'ESP';
export const CODIGO_DE_FRANCIA = 'FRA';
export const CODIGO_DE_LA_UE = 'EU27_2020';
export const ORDEN_DE_LOS_TERRITORIOS = Object.freeze([
  CODIGO_PROPIO,
  CODIGO_DE_ESPANA,
  'DEU',
  CODIGO_DE_FRANCIA,
  'ITA',
]);

export const CAPITULOS = Object.freeze([
  'empleo',
  'contratacion',
  'salarios',
  'evolucion',
  'empresas',
  'uso',
  'exposicion',
  'brecha',
]);
export const CAPITULOS_DEL_TRABAJO = Object.freeze(['empleo', 'contratacion', 'salarios', 'evolucion']);

/**
 * @param {string} id
 * @returns {string}
 */
export function numeroDelCapitulo(id) {
  const posicion = CAPITULOS.indexOf(id);
  if (posicion < 0) {
    throw new RangeError(`«${id}» no es un capítulo del dossier`);
  }
  return String(posicion + 1).padStart(2, '0');
}

export const INDICADORES = Object.freeze({
  empresas: 'empresas-ia',
  personas: 'personas-ia-generativa-usuarios-internet',
  personasTrabajo: 'personas-ia-generativa-trabajo-usuarios-internet',
  mujeres: 'mujeres-ia-generativa-usuarios-internet',
  hombres: 'hombres-ia-generativa-usuarios-internet',
  mujeresTrabajo: 'mujeres-ia-generativa-trabajo-usuarios-internet',
  hombresTrabajo: 'hombres-ia-generativa-trabajo-usuarios-internet',
  manual: 'ia-generativa-trabajo-manual-usuarios-internet',
  noManual: 'ia-generativa-trabajo-no-manual-usuarios-internet',
  ticCataluna: 'ia-generativa-trabajo-trabajador-tic',
  tic: 'ia-generativa-trabajo-tic-usuarios-internet',
  noSabe: 'ia-generativa-no-sabe-usarla',
  noSabeManual: 'ia-generativa-no-sabe-usarla-trabajador-manual',
  noSabeNoManual: 'ia-generativa-no-sabe-usarla-trabajador-no-manual',
  formacionMujeres: 'formacion-adultos-mujeres',
  formacionHombres: 'formacion-adultos-hombres',
  establecimientos: 'establecimientos-ia',
  establecimientosGenerativa: 'establecimientos-ia-generativa',
  formacion: 'formacion-adultos',
  cualificado: 'establecimientos-ia-personal-cualificado',
  directivos: 'establecimientos-ia-directivos',
  pocoCualificado: 'establecimientos-ia-personal-poco-cualificado',
  competencias: 'establecimientos-competencias-digitales',
});

const MARGEN_MINIMO = 1;
const NO_COMPARABLES = Object.freeze(['definicion_anterior', 'ruptura_de_serie']);

export const ESCALAS = Object.freeze({
  personas: Object.freeze({ maximo: 50, paso: 10 }),
  empresas: Object.freeze({ maximo: 30, paso: 10 }),
  formacion: Object.freeze({ maximo: 20, paso: 5 }),
  establecimientos: Object.freeze({ maximo: 20, paso: 5 }),
  opinion: Object.freeze({ maximo: 100, paso: 20 }),
  diferencia: Object.freeze({ maximo: 10, paso: 5 }),
});

/**
 * @param {{ maximo: number, paso: number }} base
 * @param {number[]} cifras
 * @returns {{ maximo: number, paso: number }}
 */
export function escalaPara({ maximo, paso }, cifras) {
  const mayor = Math.max(0, ...cifras);
  return { maximo: Math.max(maximo, Math.ceil(mayor / paso) * paso), paso };
}

const CASI_UNA_DE_CADA_CUATRO = Object.freeze({ desde: 22.5, hasta: 25 });
const CASI_LA_MITAD = Object.freeze({ desde: 45, hasta: 50 });
export const DOBLE = 2;

/**
 * @param {DatosGlobales} datos
 * @param {string} codigo
 * @param {string} id
 * @param {number} anio
 * @returns {number | null}
 */
export function cifraDelAnio(datos, codigo, id, anio) {
  const territorio = territorioPorCodigo(datos, codigo);
  const valor = territorio?.valores.find((candidato) => candidato.indicador === id && candidato.anio === anio);
  return valor && esComparable(valor) ? valor.valor : null;
}

/**
 * @param {DatosGlobales} datos
 * @param {string} id
 * @returns {number | null}
 */
export function anioDeLaComparacion(datos, id) {
  const propio = valorDe(datos, CODIGO_PROPIO, id);
  if (propio) {
    return propio.anio;
  }
  const anios = [...ORDEN_DE_LOS_TERRITORIOS, CODIGO_DE_LA_UE].flatMap((codigo) => {
    const valor = valorDe(datos, codigo, id);
    return valor ? [valor.anio] : [];
  });
  return anios.length ? Math.max(...anios) : null;
}

/**
 * @param {DatosGlobales} datos
 * @param {string} codigo
 * @param {string} id
 * @returns {number | null}
 */
export function cifraDe(datos, codigo, id) {
  return valorDe(datos, codigo, id)?.valor ?? null;
}

/**
 * @param {DatosGlobales} datos
 * @param {readonly string[]} ids
 * @returns {number | null}
 */
export function anioDe(datos, ids) {
  const anios = ORDEN_DE_LOS_TERRITORIOS.flatMap((codigo) =>
    ids.flatMap((id) => {
      const valor = valorDe(datos, codigo, id);
      return valor ? [valor.anio] : [];
    }),
  );
  return anios.length ? Math.max(...anios) : null;
}

/**
 * @param {{ nota: string | null }} valor
 * @returns {boolean}
 */
export function esComparable({ nota }) {
  return nota === null || !NO_COMPARABLES.includes(nota);
}

/**
 * @param {DatosGlobales} datos
 * @param {string} codigo
 * @param {string} id
 * @returns {Valor[]}
 */
export function serieComparable(datos, codigo, id) {
  return serieDe(datos, codigo, id).filter(esComparable);
}

/**
 * @param {DatosGlobales} datos
 * @param {string} codigo
 * @param {string} id
 * @returns {number[]}
 */
export function aniosNoComparables(datos, codigo, id) {
  return serieDe(datos, codigo, id)
    .filter((valor) => !esComparable(valor))
    .map(({ anio }) => anio);
}

/**
 * @param {number} cifra
 * @param {number} otra
 * @returns {Comparacion}
 */
export function comparar(cifra, otra) {
  const diferencia = resta(cifra, otra);
  if (diferencia >= MARGEN_MINIMO) {
    return 'mas';
  }
  return diferencia <= -MARGEN_MINIMO ? 'menos' : 'parecido';
}

/**
 * @param {DatosGlobales} datos
 * @param {string} id
 * @returns {{ propia: number, delante: { codigo: string, cifra: number }[], primera: boolean,
 *   segundo: { codigo: string, cifra: number } } | null}
 */
export function posicionDeCataluna(datos, id) {
  const anio = anioDeLaComparacion(datos, id);
  if (anio === null) {
    return null;
  }
  const propia = cifraDelAnio(datos, CODIGO_PROPIO, id, anio);
  const otras = ORDEN_DE_LOS_TERRITORIOS.filter((codigo) => codigo !== CODIGO_PROPIO)
    .flatMap((codigo) => {
      const cifra = cifraDelAnio(datos, codigo, id, anio);
      return cifra === null ? [] : [{ codigo, cifra }];
    })
    .sort((a, b) => b.cifra - a.cifra);
  const [segundo] = otras;
  if (propia === null || !segundo || otras.length !== ORDEN_DE_LOS_TERRITORIOS.length - 1) {
    return null;
  }
  return {
    propia,
    delante: otras.filter(({ cifra }) => comparar(cifra, propia) === 'mas'),
    primera: otras.every(({ cifra }) => comparar(propia, cifra) === 'mas'),
    segundo,
  };
}

/**
 * @param {number | null} cifra
 * @param {{ desde: number, hasta: number }} tramo
 * @returns {boolean}
 */
export function entre(cifra, { desde, hasta }) {
  return cifra !== null && cifra >= desde && cifra < hasta;
}

/**
 * @param {DatosGlobales} datos
 * @returns {boolean}
 */
export function empresasMasDelDoble(datos) {
  const serie = serieComparable(datos, CODIGO_PROPIO, INDICADORES.empresas);
  const primera = serie[0];
  const ultima = serie.at(-1);
  return !!primera && !!ultima && primera !== ultima && (veces(ultima.valor, primera.valor) ?? 0) > DOBLE;
}

/** @param {DatosGlobales} datos @returns {string} */
function varianteDeEmpresas(datos) {
  const propia = cifraDe(datos, CODIGO_PROPIO, INDICADORES.empresas);
  if (propia === null) {
    return 'neutro';
  }
  const base = entre(propia, CASI_UNA_DE_CADA_CUATRO) ? 'cuarto' : 'cifra';
  return empresasMasDelDoble(datos) ? `${base}-doble` : base;
}

/**
 * @param {DatosGlobales} datos
 * @param {[string, string]} ids
 * @param {[string, string, string]} nombres
 * @param {string} [referencia]
 * @returns {string}
 */
function varianteDePareja(datos, [idA, idB], [bMayor, aMayor, parecido], referencia = idB) {
  const anio = anioDeLaComparacion(datos, referencia);
  if (anio === null) {
    return 'neutro';
  }
  const a = cifraDelAnio(datos, CODIGO_PROPIO, idA, anio);
  const b = cifraDelAnio(datos, CODIGO_PROPIO, idB, anio);
  if (a === null || b === null) {
    return 'neutro';
  }
  const comparacion = comparar(b, a);
  if (comparacion === 'mas') {
    return bMayor;
  }
  return comparacion === 'menos' ? aMayor : parecido;
}

/** @param {DatosGlobales} datos @returns {string} */
function varianteDeOcupacion(datos) {
  const anio = anioDeLaComparacion(datos, INDICADORES.noManual);
  if (anio === null) {
    return 'neutro';
  }
  const manual = cifraDelAnio(datos, CODIGO_PROPIO, INDICADORES.manual, anio);
  const noManual = cifraDelAnio(datos, CODIGO_PROPIO, INDICADORES.noManual, anio);
  if (manual !== null && noManual !== null && (veces(noManual, manual) ?? 0) >= DOBLE) {
    return 'mucho-mas';
  }
  return varianteDePareja(datos, [INDICADORES.manual, INDICADORES.noManual], ['mas', 'menos', 'parecido']);
}

/** @param {DatosGlobales} datos @returns {string} */
function varianteDeFormacion(datos) {
  const posicion = posicionDeCataluna(datos, INDICADORES.formacion);
  if (posicion === null) {
    return cifraDe(datos, CODIGO_PROPIO, INDICADORES.formacion) === null ? 'neutro' : 'cifra';
  }
  return posicion.primera ? 'primera' : 'cifra';
}

/**
 * @param {DatosGlobales} datos
 * @returns {Record<'empresas' | 'personas' | 'genero' | 'ocupacion' | 'formacion' | 'dentro', string>}
 */
export function variantesDelTitular(datos) {
  const personas = cifraDe(datos, CODIGO_PROPIO, INDICADORES.personas);
  const dentro = varianteDePareja(
    datos,
    [INDICADORES.pocoCualificado, INDICADORES.cualificado],
    ['cualificado', 'poco', 'parecido'],
  );
  return {
    empresas: varianteDeEmpresas(datos),
    personas: personas === null ? 'neutro' : (entre(personas, CASI_LA_MITAD) && 'mitad') || 'cifra',
    genero: varianteDePareja(
      datos,
      [INDICADORES.mujeres, INDICADORES.hombres],
      ['hombres', 'mujeres', 'parecido'],
      INDICADORES.mujeres,
    ),
    ocupacion: varianteDeOcupacion(datos),
    formacion: varianteDeFormacion(datos),
    dentro,
  };
}
