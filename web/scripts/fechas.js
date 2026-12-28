// Generado desde src/comun/fechas.js; no editar esta copia.
/** @typedef {'es'|'ca'} IdiomaFecha */
/**
 * @typedef {Readonly<{anio:number,mes:number,dia:number,hora:number,minuto:number,segundo:number,diaSemana:number}>} PartesFecha
 */

export const ZONA_BARCELONA = 'Europe/Madrid';

const DIA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/u;
const DIAS_SEMANA = 7;
const CIFRAS_DEL_ANIO = 4;
const MEDIODIA = 12;
const LA_UNA = 1;
const APOSTROFA = /^[aeiouàèéíòóúh]/u;

const NOMBRES = /* @__PURE__ */ Object.freeze({
  es: /* @__PURE__ */ Object.freeze({
    mesCorto: ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sept.', 'oct.', 'nov.', 'dic.'],
    mes: [
      'enero',
      'febrero',
      'marzo',
      'abril',
      'mayo',
      'junio',
      'julio',
      'agosto',
      'septiembre',
      'octubre',
      'noviembre',
      'diciembre',
    ],
    diaCorto: ['lun.', 'mar.', 'mié.', 'jue.', 'vie.', 'sáb.', 'dom.'],
    dia: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'],
  }),
  ca: /* @__PURE__ */ Object.freeze({
    mesCorto: ['gen.', 'febr.', 'març', 'abr.', 'maig', 'juny', 'jul.', 'ag.', 'set.', 'oct.', 'nov.', 'des.'],
    mes: [
      'gener',
      'febrer',
      'març',
      'abril',
      'maig',
      'juny',
      'juliol',
      'agost',
      'setembre',
      'octubre',
      'novembre',
      'desembre',
    ],
    diaCorto: ['dl.', 'dt.', 'dc.', 'dj.', 'dv.', 'ds.', 'dg.'],
    dia: ['dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte', 'diumenge'],
  }),
});

/** @param {IdiomaFecha} idioma @returns {readonly string[]} */
export function nombresDeLosMeses(idioma) {
  return Object.freeze([...NOMBRES[idioma].mes]);
}

/** @param {number} dia @param {IdiomaFecha} idioma */
export function nombreDelDia(dia, idioma) {
  return String(NOMBRES[idioma].dia[dia - 1]);
}

/** @param {string} nombre */
export function alMesCatalan(nombre) {
  return APOSTROFA.test(nombre) ? `a l’${nombre}` : `al ${nombre}`;
}

/** @type {Map<string, Intl.DateTimeFormat>} */
const LECTORES = new Map();

/** @param {string} zona */
function lectorDeZona(zona) {
  let lector = LECTORES.get(zona);
  if (!lector) {
    lector = new Intl.DateTimeFormat('en-GB', {
      timeZone: zona,
      numberingSystem: 'latn',
      calendar: 'gregory',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    });
    LECTORES.set(zona, lector);
  }
  return lector;
}

/**
 * @param {number} anio
 * @param {number} mes
 * @param {number} dia
 */
function mediodiaUtc(anio, mes, dia) {
  const fecha = new Date(0);
  fecha.setUTCFullYear(anio, mes - 1, dia);
  return fecha.setUTCHours(MEDIODIA);
}

/** @param {number} anio @param {number} mes @param {number} dia */
function diaDeLaSemana(anio, mes, dia) {
  return new Date(mediodiaUtc(anio, mes, dia)).getUTCDay() || DIAS_SEMANA;
}

/** @param {Omit<PartesFecha, 'diaSemana'>} leidas @returns {PartesFecha} */
function partes(leidas) {
  return Object.freeze({ ...leidas, diaSemana: diaDeLaSemana(leidas.anio, leidas.mes, leidas.dia) });
}

/** @param {number|string|Date} entrada */
function instanteValido(entrada) {
  const instante = entrada instanceof Date ? entrada.getTime() : new Date(entrada).getTime();
  if (!Number.isFinite(instante)) {
    throw new TypeError('La fecha no es válida');
  }
  return instante;
}

/**
 * @param {number|string|Date} entrada
 * @param {string} [zona]
 * @returns {PartesFecha}
 */
export function partesEnZona(entrada, zona = ZONA_BARCELONA) {
  const leidas = lectorDeZona(zona).formatToParts(instanteValido(entrada));
  const campo = (/** @type {Intl.DateTimeFormatPartTypes} */ tipo) =>
    Number(leidas.find((parte) => parte.type === tipo)?.value);
  return partes({
    anio: campo('year'),
    mes: campo('month'),
    dia: campo('day'),
    hora: campo('hour'),
    minuto: campo('minute'),
    segundo: campo('second'),
  });
}

/** @param {number|string|Date} entrada @returns {PartesFecha} */
export function partesLocales(entrada) {
  const fecha = new Date(instanteValido(entrada));
  return partes({
    anio: fecha.getFullYear(),
    mes: fecha.getMonth() + 1,
    dia: fecha.getDate(),
    hora: fecha.getHours(),
    minuto: fecha.getMinutes(),
    segundo: fecha.getSeconds(),
  });
}

/** @param {number|string|Date} entrada @returns {PartesFecha} */
export function partesUtc(entrada) {
  const fecha = new Date(instanteValido(entrada));
  return partes({
    anio: fecha.getUTCFullYear(),
    mes: fecha.getUTCMonth() + 1,
    dia: fecha.getUTCDate(),
    hora: fecha.getUTCHours(),
    minuto: fecha.getUTCMinutes(),
    segundo: fecha.getUTCSeconds(),
  });
}

/** @param {string} dia @returns {PartesFecha} */
export function partesDelDia(dia) {
  const [, anio, mes, numero] = DIA_ISO.exec(dia) ?? [];
  const leidas = anio ? partesUtc(mediodiaUtc(Number(anio), Number(mes), Number(numero))) : null;
  if (!leidas || leidas.anio !== Number(anio) || leidas.mes !== Number(mes) || leidas.dia !== Number(numero)) {
    throw new TypeError('La fecha no es válida');
  }
  return leidas;
}

/** @param {number} valor */
const dosCifras = (valor) => String(valor).padStart(2, '0');

/** @param {PartesFecha} p */
export function fechaIso(p) {
  return `${String(p.anio).padStart(CIFRAS_DEL_ANIO, '0')}-${dosCifras(p.mes)}-${dosCifras(p.dia)}`;
}

/** @param {PartesFecha} p */
export function horaEscrita(p) {
  return `${dosCifras(p.hora)}:${dosCifras(p.minuto)}`;
}

/** @param {Pick<PartesFecha, 'anio'|'mes'|'dia'>} p */
export function fechaNumerica(p) {
  return `${dosCifras(p.dia)}/${dosCifras(p.mes)}/${p.anio}`;
}

/** @param {PartesFecha} p */
export function fechaNumericaConHora(p) {
  return `${fechaNumerica(p)}, ${horaEscrita(p)}`;
}

/** @param {string} nombre */
function deCatalan(nombre) {
  return APOSTROFA.test(nombre) ? `d’${nombre}` : `de ${nombre}`;
}

/**
 * @param {Pick<PartesFecha, 'anio'|'mes'|'dia'>} p
 * @param {IdiomaFecha} idioma
 * @param {boolean} completo
 */
function diaYMes(p, idioma, completo) {
  const nombre = String(NOMBRES[idioma][completo ? 'mes' : 'mesCorto'][p.mes - 1]);
  if (idioma === 'ca') {
    return `${p.dia} ${deCatalan(nombre)}`;
  }
  return completo ? `${p.dia} de ${nombre}` : `${p.dia} ${nombre}`;
}

/**
 * @param {Pick<PartesFecha, 'anio'|'mes'|'dia'>} p
 * @param {IdiomaFecha} idioma
 */
export function diaYMesEnFrase(p, idioma) {
  return diaYMes(p, idioma, true);
}

/**
 * @param {Pick<PartesFecha, 'anio'|'mes'|'dia'>} p
 * @param {IdiomaFecha} idioma
 * @param {boolean} completo
 */
function anioTrasElMes(p, idioma, completo) {
  if (idioma === 'ca') {
    return `del ${p.anio}`;
  }
  return completo ? `de ${p.anio}` : String(p.anio);
}

/** @param {Pick<PartesFecha, 'anio'|'mes'|'dia'>} p @param {IdiomaFecha} idioma */
export function fechaCorta(p, idioma) {
  return `${diaYMes(p, idioma, false)} ${anioTrasElMes(p, idioma, false)}`;
}

/** @param {PartesFecha} p @param {IdiomaFecha} idioma */
export function fechaCortaConHora(p, idioma) {
  return `${fechaCorta(p, idioma)}, ${horaEscrita(p)}`;
}

/** @param {PartesFecha} p @param {IdiomaFecha} idioma */
export function diaDeAgenda(p, idioma) {
  return `${NOMBRES[idioma].diaCorto[p.diaSemana - 1]}, ${diaYMes(p, idioma, false)}`;
}

/** @param {PartesFecha} p @param {IdiomaFecha} idioma */
export function fechaLarga(p, idioma) {
  return `${diaYMes(p, idioma, true)} ${anioTrasElMes(p, idioma, true)}`;
}

/** @param {PartesFecha} p @param {IdiomaFecha} idioma */
export function fechaCompleta(p, idioma) {
  return `${NOMBRES[idioma].dia[p.diaSemana - 1]}, ${fechaLarga(p, idioma)}`;
}

/**
 * @param {PartesFecha} p
 * @param {IdiomaFecha} idioma
 */
export function mesYAnioEnFrase(p, idioma) {
  const nombre = NOMBRES[idioma].mes[p.mes - 1];
  if (idioma === 'es') {
    return mesYAnio(p, idioma);
  }
  return `${APOSTROFA.test(String(nombre)) ? 'l’' : 'el '}${mesYAnio(p, idioma)}`;
}

/** @param {PartesFecha} p @param {IdiomaFecha} idioma */
export function mesYAnio(p, idioma) {
  return `${NOMBRES[idioma].mes[p.mes - 1]} ${anioTrasElMes(p, idioma, true)}`;
}

/**
 * @param {PartesFecha} p
 * @param {IdiomaFecha} idioma
 */
export function fechaLargaConHora(p, idioma) {
  return `${fechaLarga(p, idioma)}${idioma === 'ca' ? ',' : ''} ${aLaHora(p, idioma)}`;
}

/**
 * @param {PartesFecha} p
 */
export function horaEnFrase(p) {
  return `${p.hora}:${dosCifras(p.minuto)}`;
}

/** @param {PartesFecha} p @param {IdiomaFecha} idioma */
export function aLaHora(p, idioma) {
  if (p.hora === LA_UNA) {
    return `a la ${horaEnFrase(p)}`;
  }
  return `${idioma === 'ca' ? 'a les' : 'a las'} ${horaEnFrase(p)}`;
}

const EL_U = 1;
const L_ONZE = 11;
const DIAS_CON_APOSTROFO = /* @__PURE__ */ Object.freeze([EL_U, L_ONZE]);

/**
 * @param {string} texto
 * @param {number} dia
 * @param {IdiomaFecha} idioma
 * @param {'el'|'al'|'hasta'|'desde'|'de'} forma
 */
export function conArticulo(texto, dia, idioma, forma) {
  if (idioma === 'es') {
    return `${{ el: 'el', al: 'al', hasta: 'hasta el', desde: 'desde el', de: 'del' }[forma]} ${texto}`;
  }
  const apostrofo = DIAS_CON_APOSTROFO.includes(dia);
  const ante = apostrofo
    ? { el: 'l’', al: 'a l’', hasta: 'fins a l’', desde: 'des de l’', de: 'de l’' }
    : { el: 'el ', al: 'al ', hasta: 'fins al ', desde: 'des del ', de: 'del ' };
  return `${ante[forma]}${texto}`;
}

const CODIGO_DE_IDIOMA = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/iu;

const NOMBRES_DE_IDIOMAS = /* @__PURE__ */ Object.freeze({
  es: /* @__PURE__ */ Object.freeze({
    es: 'castellano',
    ca: 'catalán',
    en: 'inglés',
    fr: 'francés',
    de: 'alemán',
    it: 'italiano',
    pt: 'portugués',
    gl: 'gallego',
    eu: 'euskera',
    oc: 'occitano',
  }),
  ca: /* @__PURE__ */ Object.freeze({
    es: 'castellà',
    ca: 'català',
    en: 'anglès',
    fr: 'francès',
    de: 'alemany',
    it: 'italià',
    pt: 'portuguès',
    gl: 'gallec',
    eu: 'basc',
    oc: 'occità',
  }),
});

/**
 * @param {string} codigo
 * @param {IdiomaFecha} idioma
 */
export function nombreDelIdioma(codigo, idioma) {
  /** @type {Readonly<Record<string, string>>} */
  const nombres = NOMBRES_DE_IDIOMAS[idioma];
  if (!CODIGO_DE_IDIOMA.test(codigo)) {
    return codigo;
  }
  const base = codigo.toLowerCase().split('-')[0] ?? '';
  return Object.hasOwn(nombres, base) ? String(nombres[base]) : codigo.toUpperCase();
}
