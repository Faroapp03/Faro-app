const conectar = new Set(
  'a el la els les un una uns unas en es de del dels lo los las con por para i y al als amb per o d l soc soy como com trabajo treballo'.split(
    ' ',
  ),
);

export const palabrasComunes = new Set(
  (
    'hago estoy dedico manejo quiero puedo necesito primer primera llevo trabajando donde saber tengo empleo cambiar propia cuenta ' +
    'faig estic anar vull puc necessito tinc anys treballant feina canviar tota compte meva meus ' +
    'mis tras todo sobre entre que tanto luego como mi persona personas persones laboral titulo experiencia certificar certificado certificat acreditar acreditacion'
  ).split(' '),
);

const LONGITUD_RAIZ = 5;
const MINIMO_PALABRA = 3;
const MINIMO_CORRECCION = 6;
export const MINIMO_CONSULTA = 2;

/** @param {string} texto */
export function plano(texto) {
  return texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

/** @param {string} texto */
export function frase(texto) {
  const tokens =
    plano(texto)
      .replace(/l·l/g, 'll')
      .match(/[a-z0-9]+/g) ?? [];
  return tokens.filter((p) => !conectar.has(p)).join(' ');
}

/** @param {string} texto @param {string} consulta @param {string[]} palabras */
export function comparar(texto, consulta, palabras) {
  const exacta = 4,
    inicio = 3,
    completas = 2;
  if (texto === consulta) {
    return exacta;
  }
  if (texto.startsWith(consulta)) {
    return inicio;
  }
  const campo = ` ${texto} `;
  if (palabras.every((p) => campo.includes(` ${p} `))) {
    return completas;
  }
  return Number(palabras.every((p) => campo.includes(` ${p}${p.length < MINIMO_PALABRA ? ' ' : ''}`)));
}

/** @param {string} consulta */
function electricidad(consulta) {
  const instalacion =
    /\b(?:instal\w*|munt\w*|mont\w*|conect\w*|connect\w*|repar\w*|arregl\w*|pongo|poso|cambi\w*|canvi\w*)\b/.test(
      consulta,
    );
  const tomas = /\b(?:enchufes?|endolls?|interruptores?|interruptors?)\b/.test(consulta);
  const cuadros = /\b(?:cuadros? electric\w*|quadres? electric\w*|cableado electric\w*|cablejat electric\w*)\b/.test(
    consulta,
  );
  return (
    ((instalacion && (tomas || cuadros)) || (tomas && cuadros)) &&
    !/\b(?:coches?|cotxes?|vehicul\w*|industria\w*|autom\w*)\b/.test(consulta)
  );
}

/** @param {string} consulta */
function cuidados(consulta) {
  if (!/\b(?:cuido|cuidad\w*|auxiliar|cuid\w*|atenc\w*|ajudo|ayudo)\b/.test(consulta)) {
    return '';
  }
  if (/\bdomicili\w*\b/.test(consulta) && /\b(?:mayores|anci\w*|gent gran|person\w*|depend\w*|avis)\b/.test(consulta)) {
    return 'cuidadora domicilio';
  }
  if (
    /\b(?:residenc\w*|geriatr\w*)\b/.test(consulta) &&
    /\b(?:mayores|anci\w*|gent gran|geriatr\w*|depend\w*|avis)\b/.test(consulta)
  ) {
    return 'cuidadora residencia adultos';
  }
  return '';
}

/** @type {[string,RegExp,RegExp?,RegExp?][]} */
const pistas = [
  ['limpiador domestico', /\b(?:limpi\w*|netej\w*)\b/, /\b(?:casas?|cases|domicili\w*|hogares|llars?|domest\w*)\b/],
  [
    'limpieza edificios',
    /\b(?:limpi\w*|netej\w*)\b/,
    /\b(?:oficinas?|oficines|despachos?|despatxos|edifici\w*|locales|locals)\b/,
  ],
  [
    'peluquero',
    /\b(?:cort\w*|tall\w*|pein\w*|pentin\w*|tino|tint\w*|tenyeixo)\b/,
    /\b(?:pelo|cabello\w*|cabells?|melena\w*)\b/,
    /\b(?:canin\w*|perros?|goss\w*|mascot\w*)\b/,
  ],
  ['monitor ocio tiempo libre', /\bmonitor(?:a|es|as|s)?\b/, /\b(?:comedor|menjador)(?:es|s)?\b/],
  ['mecanico coches', /^(?:repar\w*|mecanic\w*|arregl\w*) (?:coches?|automoviles?|cotxes?|vehiculos?|vehicles?)$/],
  [
    'profesor natacion',
    /\b(?:ensen\w+|classes?|clases?|profesor\w*|professor\w*|monitor\w*)\b/,
    /\b(?:nadar|nedar|natacio\w*)\b/,
  ],
];

/** @type {typeof pistas} */
const especialidades = [
  ['fontanero', /^(lampisteria|fontaneria)$/],
  ['control numerico', /\bcnc\b/],
  ['patronista textil', /\bpatronista\b/, /\b(ropa|roba|textil)\b/],
  ['alicatador', /\b(?:azulejos?|rajoles)\b/, /\b(?:pongo|poso|coloc\w*|install\w*|instalo)\b/],
  ['fotografo', /\b(?:fotos?|fotograf\w*)\b/, /\b(?:boda\w*|casament\w*|retratos?|retrats?)\b/],
  ['alfarero', /\b(?:alfarero|alfarera|terrisser|terrissera)\b/, /\b(?:torno?|barro|fang)\b/],
  ['operario bodega', /\b(?:bodega|celler)\b/, /\b(?:operar\w*|elabor\w*)\b/],
  ['electricista obras', /\belectricista\b/, /\b(?:baja|baixa) tensio(?:n)?\b/],
];

/** @param {string} consulta @param {typeof pistas} reglas */
function coincidente(consulta, reglas) {
  return reglas.find(
    ([, principal, contexto, excluir]) =>
      principal.test(consulta) && (!contexto || contexto.test(consulta)) && !excluir?.test(consulta),
  )?.[0];
}

/** @param {string} consulta */
export function referencia(consulta) {
  if (electricidad(consulta)) {
    return 'electricista obras';
  }
  return coincidente(consulta, pistas) || cuidados(consulta) || coincidente(consulta, especialidades) || '';
}

/** @param {string} p */
function raiz(p) {
  if (/^(?:coches?|cotxes?|automovil\w*|automobil\w*)$/.test(p)) {
    return 'autom';
  }
  if (p.length === LONGITUD_RAIZ && p.endsWith('o')) {
    return p.slice(0, -1);
  }
  if (p.length >= LONGITUD_RAIZ) {
    return p.replace(/(?:adoras?|adors?|adores|ar)$/, '').slice(0, LONGITUD_RAIZ);
  }
  return p;
}

/** @param {string} texto */
export function terminosUtiles(texto) {
  return [
    ...new Set(
      texto
        .split(' ')
        .filter((x) => (x.length >= MINIMO_PALABRA || x === 'dj') && !palabrasComunes.has(x))
        .map(raiz),
    ),
  ];
}

/** @param {string} a @param {string} b */
export function cercana(a, b) {
  if (a === b) {
    return true;
  }
  if (a.length < MINIMO_CORRECCION || Math.abs(a.length - b.length) > 1) {
    return false;
  }
  let i = 0;
  while (a[i] === b[i]) {
    i++;
  }
  if (a.length !== b.length) {
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  }
  const despues = i + MINIMO_CONSULTA;
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(despues) === b.slice(despues))
  );
}
