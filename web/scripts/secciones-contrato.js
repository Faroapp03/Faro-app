// Generado desde src/administracion/secciones-web.js; no editar esta copia.
/**
 * Las extensiones instaladas, copiadas del registro (src/plataforma/extensiones.ts): su entrada y sus rutas de sección.
 * @type {readonly { readonly entrada: string, readonly rutasDeSeccion: Readonly<Partial<Record<IdSeccionPublica, readonly string[]>>> }[]}
 */
const EXTENSIONES = Object.freeze([]);

/** @typedef {'entender-ia'|'que-es-faro'|'como-funciona'|'recorrido'|'guias'|'biblioteca'|'datos-globales'|'doctor'|'cursos'|'encuesta'} IdSeccionPublica */
/** @typedef {Readonly<Record<IdSeccionPublica, boolean>>} PoliticaSecciones */
/** @typedef {{ readonly version: 3, readonly revision: number, readonly secciones: PoliticaSecciones }} DocumentoSecciones */
/** @typedef {{readonly id: IdSeccionPublica, readonly nombre: string, readonly rutas: readonly string[]}} SeccionWeb */
/**
 * @type {readonly SeccionWeb[]}
 */
const SECCIONES_PROPIAS = [
  { id: 'entender-ia', nombre: 'Qué es IA', rutas: ['/entender-ia.html'] },
  { id: 'que-es-faro', nombre: 'Faro', rutas: ['/que-es-faro.html'] },
  { id: 'como-funciona', nombre: 'Cómo funciona', rutas: [] },
  { id: 'recorrido', nombre: 'Empezar', rutas: ['/recorrido.html', '/informe-ejemplo.html'] },
  { id: 'guias', nombre: 'Guías', rutas: [] },
  { id: 'cursos', nombre: 'Cursos', rutas: ['/cursos.html', '/acreditaciones.html'] },
  { id: 'biblioteca', nombre: 'Biblioteca', rutas: ['/biblioteca.html'] },
  {
    id: 'datos-globales',
    nombre: 'Datos globales',
    rutas: ['/datos-globales.html', '/datos-globales-ue.html', '/datos-globales-mundo.html'],
  },
  { id: 'doctor', nombre: 'Comprobar', rutas: ['/doctor.html'] },
  { id: 'encuesta', nombre: 'Encuesta', rutas: ['/encuesta.html'] },
];

/**
 * @type {readonly SeccionWeb[]}
 */
export const SECCIONES_WEB = Object.freeze(
  SECCIONES_PROPIAS.map(({ id, nombre, rutas }) => {
    const deExtensiones = EXTENSIONES.flatMap(({ rutasDeSeccion }) => rutasDeSeccion[id] ?? []);
    return Object.freeze({
      id,
      nombre,
      rutas: Object.freeze([...rutas.slice(0, 1), ...deExtensiones, ...rutas.slice(1)]),
    });
  }),
);

const VERSION_SECCIONES = 3;
export const VERSION_SECCIONES_PUBLICAS = /** @type {const} */ (4);

/** @returns {never} */
function seccionesInvalidas() {
  throw new Error('Disponibilidad de secciones no válida');
}

/**
 * @param {unknown} entrada
 * @param {readonly string[]} claves
 * @returns {Record<string, unknown>}
 */
function objetoSecciones(entrada, claves) {
  if (entrada === null || typeof entrada !== 'object' || Array.isArray(entrada)) {
    seccionesInvalidas();
  }
  const prototipo = Object.getPrototypeOf(entrada);
  if (
    (prototipo !== Object.prototype && prototipo !== null) ||
    Object.getOwnPropertySymbols(entrada).length ||
    Object.getOwnPropertyNames(entrada).length !== claves.length
  ) {
    seccionesInvalidas();
  }
  /** @type {Record<string, unknown>} */
  const copia = {};
  for (const clave of claves) {
    const descriptor = Object.getOwnPropertyDescriptor(entrada, clave);
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) {
      seccionesInvalidas();
    }
    copia[clave] = descriptor.value;
  }
  return copia;
}

/**
 * @returns {PoliticaSecciones}
 */
export function politicaSeccionesInicial() {
  return {
    'entender-ia': true,
    'que-es-faro': true,
    'como-funciona': true,
    recorrido: true,
    guias: true,
    cursos: true,
    biblioteca: true,
    'datos-globales': true,
    doctor: true,
    encuesta: true,
  };
}

/**
 * @param {unknown} entrada
 * @returns {PoliticaSecciones}
 */
export function leerPoliticaSecciones(entrada) {
  const objeto = objetoSecciones(
    entrada,
    SECCIONES_WEB.map(({ id }) => id),
  );
  /** @type {Record<IdSeccionPublica, boolean>} */
  const politica = { ...politicaSeccionesInicial() };
  for (const { id } of SECCIONES_WEB) {
    const valor = objeto[id];
    if (typeof valor !== 'boolean') {
      seccionesInvalidas();
    }
    politica[id] = valor;
  }
  return Object.freeze(politica);
}

/** @param {unknown} entrada @returns {DocumentoSecciones} */
export function leerDocumentoSecciones(entrada) {
  const objeto = objetoSecciones(entrada, ['version', 'revision', 'secciones']);
  if (
    (objeto.version !== 1 && objeto.version !== 2 && objeto.version !== VERSION_SECCIONES) ||
    typeof objeto.revision !== 'number' ||
    !Number.isSafeInteger(objeto.revision) ||
    objeto.revision < 0
  ) {
    seccionesInvalidas();
  }
  return Object.freeze({
    version: VERSION_SECCIONES,
    revision: objeto.revision,
    secciones: leerPoliticaSecciones(seccionesDeLaVersion(objeto.version, objeto.secciones)),
  });
}

/**
 * @param {1 | 2 | 3} version
 * @param {unknown} secciones
 * @returns {unknown}
 */
function seccionesDeLaVersion(version, secciones) {
  if (version === VERSION_SECCIONES) {
    return secciones;
  }
  const nuevas = version === 1 ? ['cursos', 'encuesta'] : ['encuesta'];
  const anterior = objetoSecciones(
    secciones,
    SECCIONES_WEB.filter(({ id }) => !nuevas.includes(id)).map(({ id }) => id),
  );
  return version === 1 ? { ...anterior, cursos: false, encuesta: true } : { ...anterior, encuesta: true };
}

/**
 * @param {string} camino
 * @returns {string | undefined}
 */
export function paginaDeLaRuta(camino) {
  let ruta;
  try {
    ruta = decodeURIComponent(camino);
  } catch (error) {
    if (error instanceof URIError) {
      return undefined;
    }
    throw error;
  }
  if (!ruta.startsWith('/')) {
    return undefined;
  }
  /** @type {string[]} */
  const partes = [];
  for (const parte of ruta.replace(/\\/g, '/').split('/')) {
    if (parte === '..') {
      partes.pop();
    } else if (parte && parte !== '.') {
      partes.push(parte);
    }
  }
  const normalizada = `/${partes.join('/')}`.toLowerCase();
  return SECCIONES_WEB.flatMap(({ rutas }) => rutas).find(
    (pagina) => normalizada === pagina || normalizada === pagina.slice(0, -'.html'.length),
  );
}

/**
 * @param {string} camino
 * @returns {IdSeccionPublica | undefined}
 */
export function seccionDeLaRuta(camino) {
  const pagina = paginaDeLaRuta(camino);
  return pagina === undefined ? undefined : SECCIONES_WEB.find(({ rutas }) => rutas.includes(pagina))?.id;
}
