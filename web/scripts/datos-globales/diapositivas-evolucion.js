import { crear } from '../dom.js';
import { numeroEscrito } from './cifras.js';
import { MARGEN, pct, t } from './diapositivas-piezas.js';
import { conTexto } from './ficha.js';
import { columnas, rosquillas } from './graficos-diapositiva.js';
import { lineas } from './graficos-lineas.js';
import { miles } from './trabajo.js';

/**
 * @import { Parte } from '../textos.js'
 * @import { Diapositiva, Prueba } from './diapositivas-piezas.js'
 * @import { Paro, Personas, TasaDeEmpleo } from './trabajo.js'
 */

const ANIO_DE_LA_PANDEMIA = 2020;
const UNA_DECADA = 10;
const PASO_DE_LA_ESCALA = 10;
const MILLON_DE_PERSONAS = 1_000_000;
const DIEZ_MILLONES = 10_000_000;
const SIGNOS = Object.freeze({ 1: '+', '-1': '−', 0: '' });

/** @param {number} valor */
function personasCortas(valor) {
  if (valor >= DIEZ_MILLONES) {
    return `${numeroEscrito(valor / MILLON_DE_PERSONAS, 1)} M`;
  }
  return valor >= MILLON_DE_PERSONAS ? `${numeroEscrito(valor / MILLON_DE_PERSONAS, 2)} M` : miles(valor);
}

/** @param {number} valor */
function diferenciaDePersonas(valor) {
  const signo = /** @type {Readonly<Record<string, string>>} */ (SIGNOS)[String(Math.sign(valor))] ?? '';
  const absoluta = Math.abs(valor);
  return absoluta >= MILLON_DE_PERSONAS
    ? t('evolucion.antes.millones', { cifra: `${signo}${numeroEscrito(absoluta / MILLON_DE_PERSONAS, 1)}` })
    : t('evolucion.antes.personas', { cifra: `${signo}${miles(absoluta)}` });
}

/**
 * @param {Personas} personas
 * @param {Parte} fuente
 * @returns {Prueba}
 */
export function pruebaAntesYAhora({ anios, empleo, paro }, fuente) {
  const [desde = 0, hasta = 0] = [anios[0], anios.at(-1)];
  const extremos = (/** @type {number[]} */ serie) =>
    /** @type {[number, number]} */ ([serie[0] ?? 0, serie.at(-1) ?? 0]);
  const grupo = (/** @type {string} */ clave, /** @type {number[]} */ serie, /** @type {string} */ tono) => {
    const [antes, ahora] = extremos(serie);
    return crear(
      'div',
      { className: 'dg-antes-ahora-grupo' },
      conTexto('p', { className: 'dg-diapo-subtitulo' }, t(`evolucion.antes.${clave}`)),
      columnas(
        [
          { etiqueta: String(desde), valor: antes, tono: 'resto' },
          { etiqueta: String(hasta), valor: ahora, tono },
        ],
        personasCortas,
      ),
      conTexto('p', { className: `dg-antes-ahora-diferencia dg-g-${tono}` }, diferenciaDePersonas(ahora - antes)),
    );
  };
  const [empleoAntes, empleoAhora] = extremos(empleo);
  const [paroAntes, paroAhora] = extremos(paro);
  const variante = `${empleoAhora >= empleoAntes ? 'mas' : 'menos'}-${paroAhora <= paroAntes ? 'menos' : 'mas'}`;
  return {
    titulo: t(`evolucion.antes.titulo.${variante}`, { desde: String(desde) }),
    grafico: crear(
      'div',
      { className: 'dg-antes-ahora' },
      grupo('empleo', empleo, 'propio'),
      grupo('paro', paro, 'gris'),
    ),
    lectura: t('evolucion.antes.lectura'),
    fuente,
  };
}

/**
 * @param {Paro} paro
 * @param {Parte} fuente
 * @returns {Prueba}
 */
export function pruebaDelParo({ anio, basicos, medios, superiores }, fuente) {
  const bajaConLosEstudios = basicos - medios >= MARGEN && medios - superiores >= MARGEN;
  return {
    titulo: t(`evolucion.paro.titulo.${bajaConLosEstudios ? 'estudios' : 'neutro'}`),
    grafico: rosquillas(
      [
        { etiqueta: t('evolucion.paro.basicos'), valor: basicos, tono: 'gris' },
        { etiqueta: t('evolucion.paro.medios'), valor: medios, tono: 'gris' },
        { etiqueta: t('evolucion.paro.superiores'), valor: superiores, tono: 'propio' },
      ],
      pct,
      { cuenta: t('evolucion.paro.de100') },
    ),
    lectura: t('evolucion.paro.lectura', { anio: String(anio) }),
    fuente,
  };
}

function respuestaDelEmpleo(
  /** @type {number} */ ultima,
  /** @type {number} */ anterior,
  /** @type {boolean} */ esMaximo,
) {
  if (ultima > anterior) {
    return esMaximo ? 'maximo' : 'sube';
  }
  return ultima < anterior ? 'baja' : 'igual';
}

/** @param {number[]} tasas */
function escalaDeDiez(tasas) {
  const minimo = Math.floor(Math.min(...tasas) / PASO_DE_LA_ESCALA) * PASO_DE_LA_ESCALA;
  const maximo = Math.ceil(Math.max(...tasas) / PASO_DE_LA_ESCALA) * PASO_DE_LA_ESCALA;
  const marcas = Array.from(
    { length: (maximo - minimo) / PASO_DE_LA_ESCALA + 1 },
    (_, i) => minimo + i * PASO_DE_LA_ESCALA,
  );
  return { minimo, maximo, marcas };
}

/**
 * @param {TasaDeEmpleo} tasaDeEmpleo
 * @param {Parte} serie
 * @param {{pandemia: number | null, esMaximo: boolean}} notas
 */
function lineaDeLaTasa({ anios, tasas }, serie, { pandemia, esMaximo }) {
  return lineas({
    marcas: anios.map(String),
    series: [{ nombre: serie, valores: tasas, tono: 'propio', rotular: 'extremos' }],
    escribir: pct,
    nombre: serie,
    escala: escalaDeDiez(tasas),
    area: true,
    leyenda: false,
    notas: [
      ...(pandemia === null ? [] : [{ indice: pandemia, texto: t('evolucion.empleo10.pandemia') }]),
      ...(esMaximo ? [{ indice: anios.length - 1, texto: t('evolucion.empleo10.maximo'), encima: true }] : []),
    ],
  });
}

/**
 * @param {{tasaDeEmpleo: TasaDeEmpleo, personas: Personas, paro: Paro}} resumen
 * @returns {Diapositiva}
 */
export function diapositivaDeEvolucion({ tasaDeEmpleo: { anios, tasas }, personas, paro }) {
  const fuente = t('fuente.eurostat');
  const ultima = tasas.at(-1) ?? 0;
  const esMaximo = ultima >= Math.max(...tasas);
  const pandemia = anios.indexOf(ANIO_DE_LA_PANDEMIA);
  const caidas = tasas.flatMap((tasa, i) => (i > 0 && tasa < (tasas[i - 1] ?? tasa) ? [i] : []));
  const cayoEnLaPandemia = caidas.includes(pandemia);
  const serie = t('evolucion.empleo10.serie');
  const tramo = (anios.at(-1) ?? 0) - (anios[0] ?? 0);
  const valores = {
    anio: String(anios.at(-1)),
    anos: String(tramo),
    cifra: numeroEscrito(ultima, 0),
    antes: numeroEscrito(tasas[0] ?? 0, 0),
    desde: String(anios[0]),
  };
  const como = respuestaDelEmpleo(ultima, tasas.at(-2) ?? ultima, esMaximo);
  return {
    id: 'evolucion',
    tema: t('evolucion.tema'),
    respuesta: t(
      `evolucion.empleo10.respuesta.${como}${como === 'maximo' && tramo === UNA_DECADA ? '.decada' : ''}`,
      valores,
    ),
    explicacion: t(
      `evolucion.empleo10.explicacion${cayoEnLaPandemia && caidas.length === 1 ? '.pandemia' : ''}`,
      valores,
    ),
    principal: {
      titulo: serie,
      grafico: lineaDeLaTasa({ anios, tasas }, serie, { pandemia: cayoEnLaPandemia ? pandemia : null, esMaximo }),
    },
    fuente,
    pruebas: [pruebaAntesYAhora(personas, fuente), pruebaDelParo(paro, fuente)],
  };
}
