// Generado desde src/comun/titulo-breve.js; no editar esta copia.
/**
 * @typedef {'es' | 'ca'} IdiomaDelTitulo
 */

const BARRA = '/';
const SEPARADOR_DOBLE = ` ${BARRA} `;
const ENTRE_PALABRAS = /(\s+|-)/;
const DISYUNCION = ' o ';
const DISYUNCION_ANTE_O = ' u ';
const EMPIEZA_POR_O = /^h?[oó]/i;
const AHORRO_MINIMO = 3;
const ESSA = 'essa';

const VOCAL = /[aeiouáéíóúàèòïü]/;
const VOCAL_DE_GENERO = /^[aeo]$/;
const ACABA_EN_VOCAL_DE_GENERO = /[aeo]$/;
const FEMENINA_CATALANA = /(a|es)$/;
const TILDE = /[áéíóúàèò]/g;
const MARCAS_DIACRITICAS = /[\u0300-\u036f]/g;
const TILDE_FINAL = /[áéíóú](?=[^aeiouáéíóúü]+$)/;

/** @param {string} letra */
function sinTilde(letra) {
  return letra.normalize('NFD').replace(MARCAS_DIACRITICAS, '');
}
/** @param {string | undefined} letra */
function esVocal(letra) {
  return letra !== undefined && VOCAL.test(letra);
}
/** @param {string} letra */
function esFuerte(letra) {
  return 'aeo'.includes(sinTilde(letra));
}
/** @param {string} texto */
function conMayuscula(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/**
 * @param {string} palabra
 * @param {number} i
 */
function esUConsonante(palabra, i) {
  return 'uü'.includes(palabra[i] ?? '-') && 'qg'.includes(palabra[i - 1] ?? '-') && esVocal(palabra[i + 1]);
}

/**
 * @param {string} palabra
 * @param {number[]} grupo
 * @param {number} i
 * @param {IdiomaDelTitulo} idioma
 */
function hayHiato(palabra, grupo, i, idioma) {
  const anterior = /** @type {number} */ (grupo[grupo.length - 1]);
  const previa = /** @type {string} */ (palabra[anterior]);
  const actual = /** @type {string} */ (palabra[i]);
  if ('ïü'.includes(actual)) {
    return true;
  }
  if (esFuerte(previa) && esFuerte(actual)) {
    return true;
  }
  return idioma === 'ca' && grupo.length === 1 && !esFuerte(previa) && esFuerte(actual);
}

/**
 * @param {string} palabra
 * @param {IdiomaDelTitulo} idioma
 * @returns {number[][]}
 */
function silabas(palabra, idioma) {
  /** @type {number[][]} */
  const grupos = [];
  for (let i = 0; i < palabra.length; i++) {
    if (!esVocal(palabra[i]) || esUConsonante(palabra, i)) {
      continue;
    }
    const grupo = grupos.at(-1);
    const seguida = grupo !== undefined && grupo[grupo.length - 1] === i - 1;
    if (seguida && !hayHiato(palabra, grupo, i, idioma)) {
      grupo.push(i);
    } else {
      grupos.push([i]);
    }
  }
  return grupos;
}

/**
 * @param {string} palabra
 * @param {number[]} grupo
 * @param {IdiomaDelTitulo} idioma
 */
function nucleo(palabra, grupo, idioma) {
  const fuerte = grupo.find((i) => esFuerte(/** @type {string} */ (palabra[i])));
  if (fuerte !== undefined) {
    return fuerte;
  }
  return /** @type {number} */ (idioma === 'es' ? grupo[grupo.length - 1] : grupo[0]);
}

/**
 * @param {string} palabra
 * @param {IdiomaDelTitulo} idioma
 */
function esAguda(palabra, idioma) {
  const final = /** @type {string} */ (palabra[palabra.length - 1]);
  if (idioma === 'es') {
    return !esVocal(final) && !'ns'.includes(final);
  }
  const raiz = final === 's' ? palabra.slice(0, -1) : palabra;
  const ultima = raiz.length - 1;
  if (/[ei]n$/.test(raiz)) {
    return false;
  }
  if (!esVocal(raiz[ultima])) {
    return true;
  }
  return (
    'iu'.includes(/** @type {string} */ (raiz[ultima])) && esVocal(raiz[ultima - 1]) && !esUConsonante(raiz, ultima - 1)
  );
}

/**
 * @param {string} palabra
 * @param {IdiomaDelTitulo} idioma
 */
function vocalTonica(palabra, idioma) {
  const conTilde = [...palabra.matchAll(TILDE)].at(-1);
  if (conTilde?.index !== undefined) {
    return conTilde.index;
  }
  const grupos = silabas(palabra, idioma);
  if (!grupos.length) {
    return -1;
  }
  const llana = !esAguda(palabra, idioma) && grupos.length > 1;
  const grupo = /** @type {number[]} */ (grupos[grupos.length - (llana ? 2 : 1)]);
  return nucleo(palabra, grupo, idioma);
}

/**
 * @param {string} entera
 * @param {string} terminacion
 * @param {IdiomaDelTitulo} idioma
 * @returns {string | null}
 */
function deshacerPalabra(entera, terminacion, idioma) {
  if (!esVocal(terminacion[0])) {
    return null;
  }
  if (terminacion.length === 1) {
    if (ACABA_EN_VOCAL_DE_GENERO.test(entera)) {
      return entera.slice(0, -1) + terminacion;
    }
    const base = idioma === 'es' ? entera.replace(TILDE_FINAL, sinTilde) : entera;
    return base + terminacion;
  }
  if (terminacion === ESSA && ACABA_EN_VOCAL_DE_GENERO.test(entera)) {
    return entera.slice(0, -1) + ESSA;
  }
  const tonica = vocalTonica(entera, idioma);
  if (
    tonica < 0 ||
    sinTilde(/** @type {string} */ (entera[tonica])) !== sinTilde(/** @type {string} */ (terminacion[0]))
  ) {
    return null;
  }
  return entera.slice(0, tonica) + terminacion;
}

/**
 * @param {string} otra
 * @param {IdiomaDelTitulo} idioma
 * @returns {string[]}
 */
function terminacionesPosibles(otra, idioma) {
  const posibles = [];
  const ultima = otra[otra.length - 1] ?? '';
  if (VOCAL_DE_GENERO.test(ultima)) {
    posibles.push(ultima);
  }
  const tonica = vocalTonica(otra, idioma);
  const desdeLaTonica = tonica < 0 ? '' : otra.slice(tonica);
  if (desdeLaTonica.length > 1 && otra.length - desdeLaTonica.length >= AHORRO_MINIMO) {
    posibles.push(desdeLaTonica);
  }
  return posibles;
}

/**
 * @param {string} entera
 * @param {string} otra
 * @param {IdiomaDelTitulo} idioma
 * @returns {string | null}
 */
function terminacion(entera, otra, idioma) {
  const posibles = terminacionesPosibles(otra, idioma);
  return posibles.find((posible) => deshacerPalabra(entera, posible, idioma) === otra) ?? null;
}

/**
 * @param {string} masculina
 * @param {string} femenina
 * @param {IdiomaDelTitulo} idioma
 */
function sonFormasDeGenero(masculina, femenina, idioma) {
  if (idioma === 'es') {
    return deshacerPalabra(masculina, 'a', idioma) === femenina;
  }
  return FEMENINA_CATALANA.test(femenina) && terminacion(masculina, femenina, idioma) !== null;
}

/**
 * @param {string} masculina
 * @param {string} femenina
 * @param {IdiomaDelTitulo} idioma
 * @returns {string | null}
 */
function palabraBreve(masculina, femenina, idioma) {
  if (masculina === femenina) {
    return masculina;
  }
  if (!sonFormasDeGenero(masculina, femenina, idioma)) {
    return null;
  }
  const fin = terminacion(masculina, femenina, idioma);
  return fin === null ? null : `${masculina}${BARRA}${fin}`;
}

/**
 * @param {string} titulo
 * @returns {string[]}
 */
function formasDeEsco(titulo) {
  return [
    ...new Set(
      titulo
        .split(BARRA)
        .map((forma) => forma.trim())
        .filter(Boolean),
    ),
  ];
}

/**
 * @param {string} forma
 */
function formaComparable(forma) {
  return forma.replace(/\s+/g, ' ').replace(/^\p{Lu}(?=\p{Ll})/u, (inicial) => inicial.toLowerCase());
}

/**
 * @param {string[]} izquierda
 * @param {string[]} derecha
 * @param {IdiomaDelTitulo} idioma
 * @returns {[string, string] | null}
 */
function formasConBarraEnUnaPalabra(izquierda, derecha, idioma) {
  const masculina = /** @type {string} */ (izquierda[izquierda.length - 1]);
  const tras = /** @type {string} */ (derecha[0]);
  const femenina = sonFormasDeGenero(masculina, tras, idioma) ? tras : deshacerPalabra(masculina, tras, idioma);
  if (femenina === null || !sonFormasDeGenero(masculina, femenina, idioma)) {
    return null;
  }
  const antes = izquierda.slice(0, -1).join('');
  const despues = derecha.slice(1).join('');
  return [`${antes}${masculina}${despues}`, `${antes}${femenina}${despues}`];
}

/**
 * @param {string} titulo
 * @param {IdiomaDelTitulo} idioma
 * @returns {[string, string] | null}
 */
export function dosFormasDelTitulo(titulo, idioma) {
  const formas = [...new Set(formasDeEsco(titulo).map(formaComparable))];
  if (formas.length !== 2) {
    return null;
  }
  const [izquierda, derecha] = /** @type {[string[], string[]]} */ (formas.map((forma) => forma.split(ENTRE_PALABRAS)));
  if (izquierda.length === derecha.length) {
    return /** @type {[string, string]} */ ([formas[0], formas[1]]);
  }
  return formasConBarraEnUnaPalabra(izquierda, derecha, idioma);
}

/**
 * @param {string} breve
 * @param {IdiomaDelTitulo} idioma
 * @returns {[string, string] | null}
 */
export function formasDeTituloBreve(breve, idioma) {
  if (!breve.includes(BARRA)) {
    return null;
  }
  const enteras = [];
  const otras = [];
  for (const parte of breve.split(ENTRE_PALABRAS)) {
    const [entera, fin] = /** @type {[string, ...string[]]} */ (parte.split(BARRA));
    const otra = fin === undefined ? entera : deshacerPalabra(entera, fin, idioma);
    if (otra === null) {
      return null;
    }
    enteras.push(entera);
    otras.push(otra);
  }
  const primera = enteras.join('');
  const segunda = otras.join('');
  return [primera, segunda];
}

/**
 * @param {string} masculina
 * @param {string} femenina
 * @param {boolean} esSeparador
 * @param {IdiomaDelTitulo} idioma
 */
function parteBreve(masculina, femenina, esSeparador, idioma) {
  if (!esSeparador) {
    return palabraBreve(masculina, femenina, idioma);
  }
  return masculina === femenina ? masculina : null;
}

/**
 * @param {string} titulo
 * @param {IdiomaDelTitulo} idioma
 * @returns {{ partes: [string[], string[]], breve: string } | null}
 */
function fusion(titulo, idioma) {
  const formas = dosFormasDelTitulo(titulo, idioma);
  if (!formas) {
    return null;
  }
  const [masculinas, femeninas] = /** @type {[string[], string[]]} */ (
    formas.map((forma) => forma.split(ENTRE_PALABRAS))
  );
  if (masculinas.length !== femeninas.length) {
    return null;
  }
  const esSeparador = (/** @type {number} */ i) => i % 2 === 1;
  const breves = masculinas.map((parte, i) =>
    parteBreve(parte, /** @type {string} */ (femeninas[i]), esSeparador(i), idioma),
  );
  if (breves.includes(null)) {
    return null;
  }
  const breve = breves.join('');
  const deshecha = formasDeTituloBreve(breve, idioma);
  if (deshecha?.[0] !== formas[0] || deshecha?.[1] !== formas[1]) {
    return null;
  }
  /** @type {[string[], string[]]} */
  const partes = [masculinas, femeninas];
  return { partes, breve };
}

/**
 * @param {string} titulo
 * @param {IdiomaDelTitulo} idioma
 * @returns {string[]}
 */
function formasEnteras(titulo, idioma) {
  const deEsco = formasDeEsco(titulo);
  if (deEsco.length !== 2) {
    return deEsco;
  }
  const [masculina, femenina] = /** @type {[string, string]} */ (dosFormasDelTitulo(titulo, idioma) ?? deEsco);
  return [masculina, femenina];
}

/**
 * @param {string} titulo
 * @param {IdiomaDelTitulo} idioma
 * @returns {string}
 */
export function tituloDoble(titulo, idioma) {
  return conMayuscula(formasEnteras(titulo, idioma).join(SEPARADOR_DOBLE));
}

/**
 * @param {string} titulo
 * @param {IdiomaDelTitulo} idioma
 * @returns {string}
 */
export function tituloEnUnaFrase(titulo, idioma) {
  return fusion(titulo, idioma)?.breve ?? formasEnteras(titulo, idioma).join(SEPARADOR_DOBLE);
}

/**
 * @param {string} titulo
 * @param {IdiomaDelTitulo} idioma
 * @returns {string}
 */
export function tituloParaVer(titulo, idioma) {
  return conMayuscula(tituloEnUnaFrase(titulo, idioma));
}

/**
 * @param {string[]} textos
 * @param {IdiomaDelTitulo} idioma
 */
function unirConO(textos, idioma) {
  return textos.reduce((unido, texto) => {
    const enlace = idioma === 'es' && EMPIEZA_POR_O.test(texto) ? DISYUNCION_ANTE_O : DISYUNCION;
    return `${unido}${enlace}${texto}`;
  });
}

/**
 * @param {[string[], string[]]} partes
 * @param {IdiomaDelTitulo} idioma
 */
function leerJuntas([primeras, segundas], idioma) {
  const distintas = primeras.flatMap((parte, i) => (parte === segundas[i] ? [] : [i]));
  const desde = distintas[0] ?? 0;
  const hasta = (distintas[distintas.length - 1] ?? 0) + 1;
  const tramo = (/** @type {string[]} */ palabras) => palabras.slice(desde, hasta).join('');
  const centro = unirConO([tramo(primeras), tramo(segundas)], idioma);
  return `${primeras.slice(0, desde).join('')}${centro}${primeras.slice(hasta).join('')}`;
}

/**
 * @param {string} titulo
 * @param {IdiomaDelTitulo} idioma
 * @returns {string | null}
 */
export function formasLeidas(titulo, idioma) {
  const fusionado = fusion(titulo, idioma);
  return fusionado ? leerJuntas(fusionado.partes, idioma) : null;
}

/**
 * @param {string} titulo
 * @param {IdiomaDelTitulo} idioma
 * @returns {string}
 */
export function nombreAccesible(titulo, idioma) {
  const formas = formasLeidas(titulo, idioma);
  const visto = tituloParaVer(titulo, idioma);
  return formas === null ? visto : `${visto} (${formas})`;
}
