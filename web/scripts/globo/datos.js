import { serieDe } from '../datos-globales/datos.js';

/**
 * @import { DatosGlobales, Indicador, Territorio, Valor } from '../datos-globales/datos.js'
 * @import { Calculado, CifraCalculada } from '../datos-globales/calculados.js'
 * @import { Idioma } from '../textos.js'
 */

const IA = Object.freeze({
  empresas: 'empresas-ia',
  personas: 'personas-ia-generativa',
  personasTrabajo: 'personas-ia-generativa-trabajo',
  mujeres: 'mujeres-ia-generativa',
  hombres: 'hombres-ia-generativa',
  mujeresTrabajo: 'mujeres-ia-generativa-trabajo',
  hombresTrabajo: 'hombres-ia-generativa-trabajo',
  noManual: 'ia-generativa-trabajo-no-manual',
  manual: 'ia-generativa-trabajo-manual',
  tic: 'ia-generativa-trabajo-tic',
});

const EXPOSICION = Object.freeze({ alta: 'exposicion-alta', alguna: 'exposicion-alguna' });

/**
 * @typedef {{ clave: 'empresas' | 'nacional' | 'nacional-personas', indicador: Indicador, serie: Valor[] }} BloqueDeSerie
 * @typedef {{ clave: 'personas', indicador: Indicador, total: Valor, trabajo: Valor | null }} BloquePersonas
 * @typedef {{ uso: 'cualquier-uso' | 'para-trabajar', mujeres: Valor, hombres: Valor }} Par
 * @typedef {{ clave: 'genero', indicador: Indicador, pares: Par[] }} BloqueGenero
 * @typedef {{ clave: 'trabajo', indicador: Indicador, noManual: Valor, manual: Valor, tic: Valor | null }} BloqueTrabajo
 * @typedef {{ indicador: Calculado, cifra: CifraCalculada }} Calculada
 * @typedef {{ clave: 'exposicion', indicador: Calculado, alta: Calculada, alguna: Calculada | null }} BloqueExposicion
 * @typedef {BloqueDeSerie | BloquePersonas | BloqueGenero | BloqueTrabajo | BloqueExposicion} Bloque
 */

/**
 * @param {Territorio} territorio
 * @returns {string}
 */
export function codigoEnElMapa({ codigo, iso3 }) {
  return iso3 ?? codigo;
}

/**
 * @param {string} iso3
 * @returns {string}
 */
export function idNacional(iso3) {
  return `empresas-ia-nacional-${iso3.toLowerCase()}`;
}

/**
 * @param {string} iso3
 * @returns {string}
 */
export function idNacionalDePersonas(iso3) {
  return `personas-ia-nacional-${iso3.toLowerCase()}`;
}

/**
 * @typedef {{ datos: DatosGlobales, territorio: Territorio, medido: (id: string) => Indicador | null,
 *   ultimo: (id: string) => Valor | null }} Lector
 */

/** @param {Lector} lector @returns {Bloque[]} */
function deEmpresas({ datos, territorio, medido }) {
  const indicador = medido(IA.empresas);
  const serie = serieDe(datos, territorio.codigo, IA.empresas);
  return indicador && serie.length > 0 ? [{ clave: 'empresas', indicador, serie }] : [];
}

/** @param {Lector} lector @returns {Bloque[]} */
function dePersonas({ medido, ultimo }) {
  const [indicador, total] = [medido(IA.personas), ultimo(IA.personas)];
  return indicador && total ? [{ clave: 'personas', indicador, total, trabajo: ultimo(IA.personasTrabajo) }] : [];
}

/** @param {Lector} lector @returns {Bloque[]} */
function deGenero({ medido, ultimo }) {
  const pares = /** @type {const} */ ([
    ['cualquier-uso', IA.mujeres, IA.hombres],
    ['para-trabajar', IA.mujeresTrabajo, IA.hombresTrabajo],
  ]).flatMap(([uso, deMujeres, deHombres]) => {
    const [mujeres, hombres] = [ultimo(deMujeres), ultimo(deHombres)];
    return mujeres && hombres ? [{ uso, mujeres, hombres }] : [];
  });
  const indicador = medido(IA.mujeres) ?? medido(IA.mujeresTrabajo);
  return indicador && pares.length > 0 ? [{ clave: 'genero', indicador, pares }] : [];
}

/** @param {Lector} lector @returns {Bloque[]} */
function deTrabajo({ medido, ultimo }) {
  const [indicador, noManual, manual] = [medido(IA.noManual), ultimo(IA.noManual), ultimo(IA.manual)];
  return indicador && noManual && manual
    ? [{ clave: 'trabajo', indicador, noManual, manual, tic: ultimo(IA.tic) }]
    : [];
}

/**
 * @param {DatosGlobales} datos
 * @param {string} id
 * @param {string | null} iso3
 * @returns {Calculada | null}
 */
function calculada({ calculados }, id, iso3) {
  const indicador = calculados.find((uno) => uno.id === id);
  const cifra = indicador?.valores.find(({ territorio }) => territorio === iso3);
  return indicador && cifra ? { indicador, cifra } : null;
}

/** @param {Lector} lector @returns {Bloque[]} */
function deExposicion({ datos, territorio }) {
  const alta = calculada(datos, EXPOSICION.alta, territorio.iso3);
  return alta
    ? [
        {
          clave: 'exposicion',
          indicador: alta.indicador,
          alta,
          alguna: calculada(datos, EXPOSICION.alguna, territorio.iso3),
        },
      ]
    : [];
}

/**
 * @param {'nacional' | 'nacional-personas'} clave
 * @param {(iso3: string) => string} idDe
 */
function deMedidaNacional(clave, idDe) {
  return /** @param {Lector} lector @returns {Bloque[]} */ ({ datos, territorio, medido }) => {
    const indicador = territorio.iso3 ? medido(idDe(territorio.iso3)) : null;
    const serie = indicador ? serieDe(datos, territorio.codigo, indicador.id) : [];
    return indicador && serie.length > 0 ? [{ clave, indicador, serie }] : [];
  };
}
const deNacional = deMedidaNacional('nacional', idNacional);
const deNacionalDePersonas = deMedidaNacional('nacional-personas', idNacionalDePersonas);

/**
 * @param {DatosGlobales} datos
 * @param {Territorio} territorio
 * @returns {Bloque[]}
 */
export function bloquesDeIa(datos, territorio) {
  /** @param {string} id */
  const medido = (id) => datos.indicadores.find((uno) => uno.id === id && uno.naturaleza === 'medido') ?? null;
  /** @param {string} id */
  const ultimo = (id) => (medido(id) ? (territorio.valores.find((uno) => uno.indicador === id) ?? null) : null);
  const lector = { datos, territorio, medido, ultimo };
  return [deEmpresas, dePersonas, deGenero, deTrabajo, deNacional, deNacionalDePersonas, deExposicion].flatMap(
    (bloque) => bloque(lector),
  );
}

/**
 * @param {DatosGlobales} datos
 * @returns {Territorio[]}
 */
export function paisesConIa(datos) {
  const conIa = datos.territorios.filter(
    (territorio) =>
      (territorio.tipo === 'pais' || territorio.tipo === 'region') && bloquesDeIa(datos, territorio).length > 0,
  );
  const yaEstan = new Set(datos.territorios.map(({ iso3 }) => iso3));
  /** @type {Map<string, Territorio>} */
  const soloCalculados = new Map();
  for (const { territorio: iso3, nombre } of datos.calculados.find(({ id }) => id === EXPOSICION.alta)?.valores ?? []) {
    if (!yaEstan.has(iso3)) {
      soloCalculados.set(iso3, Object.freeze({ codigo: iso3, iso3, tipo: 'pais', nombre, valores: Object.freeze([]) }));
    }
  }
  return [...conIa, ...soloCalculados.values()];
}

/**
 * @param {readonly Territorio[]} paises
 * @param {Idioma} idioma
 * @returns {Territorio[]}
 */
export function paisesDeLaLista(paises, idioma) {
  const alfabetico = new Intl.Collator(idioma, { sensitivity: 'base' });
  return [...paises].sort((a, b) => alfabetico.compare(a.nombre[idioma], b.nombre[idioma]));
}
