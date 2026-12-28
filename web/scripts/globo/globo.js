import { direccionDeLaBandera } from '../datos-globales/banderas.js';
import { leerDatosGlobales } from '../datos-globales/datos.js';
import { alCambiarIdioma, escribir, escribirAtributo } from '../idioma.js';
import { idiomaActual, traducible } from '../textos.js';
import { codigoEnElMapa, paisesConIa, paisesDeLaLista } from './datos.js';
import { centrarEn, coordenadasEn, proyectar, radioEnPixeles, ZOOM } from './esfera.js';
import { pintarFicha } from './ficha.js';
import { FronterasInvalidas, lineasDeFronteras, mapaDeTerritorios, territorioEn } from './fronteras.js';
import { escuchar } from './interaccion.js';
import { lucesDe, marcaBajo } from './luces.js';
import { anuncio, crearPartes, descripcion } from './panel.js';
import { crearPintor } from './pintor.js';
import { crearPintorPlano, proyeccionPlana, radioPlano, vistaPlana } from './plano.js';
import {
  ajustarLienzo,
  cargarBanderas,
  cargarFronteras,
  cargarTierra,
  coloresDe,
  RecursoSinCargar,
} from './recursos.js';
import { escucharSelector, pintarOpciones } from './selector.js';
import { SinWebgl } from './webgl.js';

/**
 * @import { DatosGlobales, Territorio } from '../datos-globales/datos.js'
 * @import { Vista } from './esfera.js'
 * @import { Fronteras } from './fronteras.js'
 * @import { Puntero } from './interaccion.js'
 * @import { Luz } from './luces.js'
 * @import { Partes } from './panel.js'
 * @import { Pintor } from './pintor.js'
 */

const MAPA = Object.freeze({ ancho: 2048, alto: 1024 });
const CENTRO_SIN_CONTORNO = Object.freeze({ longitud: 10, latitud: 45 });
const ELEGIDOS_AL_ABRIR = Object.freeze(['ESP']);

/**
 * @typedef {Object} Estado
 * @property {Vista} vista
 * @property {Territorio | null} elegido
 * @property {HTMLElement | null} abridor
 * @property {{ fronteras: Fronteras, indices: Map<string, number> } | null} mapa
 * @property {AbortController | null} ficha
 * @property {Pintor | null} pintor
 * @property {HTMLCanvasElement | null} plano
 * @property {Luz[]} luces
 * @property {boolean} pintadoPendiente
 * @property {boolean} cerrado
 */
/**
 * @typedef {Object} Globo
 * @property {Partes} partes
 * @property {(() => void) | undefined} alPintarFicha
 * @property {DatosGlobales} datos
 * @property {readonly Territorio[]} paises
 * @property {Estado} estado
 * @property {AbortSignal} senal
 */

/**
 * @param {Estado} estado
 * @returns {number[]}
 */
function elegidosEnElMapa({ elegido, mapa }) {
  if (!elegido || !mapa) {
    return [];
  }
  const codigo = codigoEnElMapa(elegido);
  const dentro = mapa.fronteras.territorios.filter(({ dentroDe }) => dentroDe === codigo);
  return [codigo, ...dentro.map((territorio) => territorio.codigo)]
    .map((uno) => mapa.indices.get(uno) ?? 0)
    .filter((indice) => indice > 0);
}

/**
 * @param {Estado} estado
 */
function pedirPintado(estado) {
  if (!estado.pintor || estado.pintadoPendiente || estado.cerrado) {
    return;
  }
  estado.pintadoPendiente = true;
  requestAnimationFrame(() => {
    estado.pintadoPendiente = false;
    if (!estado.cerrado) {
      estado.pintor?.pintar(estado.vista, elegidosEnElMapa(estado));
    }
  });
}

/** @param {Estado} estado */
function ponerLuces({ pintor, luces, elegido }) {
  pintor?.ponerLuces(luces, elegido?.codigo ?? null);
}

/** @param {Estado} estado */
function centrarEnElElegido(estado) {
  const codigo = estado.elegido ? codigoEnElMapa(estado.elegido) : null;
  const enElMapa = estado.mapa?.fronteras.territorios.find((territorio) => territorio.codigo === codigo);
  estado.vista = centrarEn(estado.vista, enElMapa?.centro);
}

/**
 * @param {Globo} globo
 * @returns {HTMLElement | null}
 */
function repintar(globo) {
  const { partes, datos, paises, estado } = globo;
  pintarOpciones(partes.selector, paisesDeLaLista(paises, idiomaActual()), estado.elegido);
  estado.ficha?.abort();
  const ficha = new AbortController();
  estado.ficha = ficha;
  let titulo;
  try {
    titulo = estado.elegido
      ? pintarFicha({ ...partes.ficha, signal: ficha.signal }, datos, estado.elegido, partes.nivel)
      : null;
  } catch (error) {
    ficha.abort();
    throw error;
  }
  if (!titulo) {
    for (const sitio of Object.values(partes.ficha)) {
      sitio.replaceChildren();
    }
  }
  globo.alPintarFicha?.();
  escribirAtributo(partes.lienzo, 'aria-label', descripcion(estado.elegido));
  ponerLuces(estado);
  pedirPintado(estado);
  return titulo;
}

/**
 * @param {Globo} globo
 * @param {Territorio} territorio
 * @param {HTMLElement} abridor
 */
function elegir(globo, territorio, abridor) {
  const { partes, estado } = globo;
  estado.elegido = territorio;
  estado.abridor = abridor;
  centrarEnElElegido(estado);
  const titulo = repintar(globo);
  escribir(partes.estado, anuncio(territorio));
  if (abridor === partes.lienzo) {
    titulo?.focus();
  }
}

/**
 * @param {Globo} globo
 * @returns {boolean}
 */
function volverAlAbridor({ partes, estado }) {
  const enLaFicha = Object.values(partes.ficha).some((sitio) => sitio.contains(document.activeElement));
  if (!estado.abridor || !enLaFicha) {
    return false;
  }
  estado.abridor.focus();
  return true;
}

/**
 * @param {Globo} globo
 * @param {Puntero} puntero
 */
function territorioBajo({ partes, paises, estado }, { clientX, clientY }) {
  const caja = partes.lienzo.getBoundingClientRect();
  const { radio, proyeccion, coordenadasEn: puntoEn } = proyeccionDe(estado, caja);
  const [derecha, arriba] = [clientX - caja.left - caja.width / 2, caja.top + caja.height / 2 - clientY];
  const punto = { derecha, arriba, radio, proyeccion };
  const marca = marcaBajo(estado.luces, estado.vista, punto, estado.elegido?.codigo ?? null);
  const deLaMarca = marca ? (paises.find(({ codigo }) => codigo === marca.codigo) ?? null) : null;
  if (deLaMarca) {
    return { enElMapa: null, conDatos: deLaMarca };
  }
  const coordenadas = puntoEn(estado.vista, derecha / radio, arriba / radio);
  const enElMapa = coordenadas && estado.mapa ? territorioEn(estado.mapa.fronteras, coordenadas) : null;
  const deCodigo = (/** @type {string | null | undefined} */ codigo) =>
    paises.find((uno) => codigoEnElMapa(uno) === codigo) ?? null;
  const conDatos = deCodigo(enElMapa?.codigo) ?? deCodigo(enElMapa?.dentroDe);
  return { enElMapa, conDatos };
}

/**
 * @param {Estado} estado
 * @param {{ width: number, height: number }} caja
 */
function proyeccionDe(estado, { width: ancho, height: alto }) {
  if (!estado.plano) {
    return { radio: radioEnPixeles(ancho, alto, estado.vista.zoom), proyeccion: proyectar, coordenadasEn };
  }
  const plana = proyeccionPlana(ancho, alto);
  return {
    radio: radioPlano(ancho, alto, estado.vista.zoom),
    proyeccion: plana.proyectar,
    coordenadasEn: plana.coordenadasEn,
  };
}

/** @param {Estado} estado @param {Vista} vista */
function acotada({ plano }, vista) {
  return plano ? vistaPlana(vista, plano.clientWidth, plano.clientHeight) : vista;
}

/** @param {Globo} globo */
function controlesDe(globo) {
  const { partes, estado } = globo;
  return {
    vista: () => estado.vista,
    radio: (/** @type {number} */ ancho, /** @type {number} */ alto, /** @type {number} */ zoom) =>
      estado.plano ? radioPlano(ancho, alto, zoom) : radioEnPixeles(ancho, alto, zoom),
    mover: (/** @type {Vista} */ vista) => {
      estado.vista = acotada(estado, vista);
      pedirPintado(estado);
    },
    pulsar: (/** @type {Puntero} */ puntero) => {
      const { enElMapa, conDatos } = territorioBajo(globo, puntero);
      if (conDatos) {
        elegir(globo, conDatos, partes.lienzo);
      } else if (enElMapa) {
        escribir(partes.estado, traducible('globo.sin-datos'));
      }
    },
    sobreDatos: (/** @type {Puntero} */ puntero) => territorioBajo(globo, puntero).conDatos !== null,
    volver: () => volverAlAbridor(globo),
    centrar: () => {
      centrarEnElElegido(estado);
      estado.vista = acotada(estado, estado.vista);
      pedirPintado(estado);
    },
  };
}

/**
 * @param {Partes} partes
 * @param {string} clave
 */
function ocultarEscena(partes, clave) {
  partes.escena.hidden = true;
  partes.aviso.hidden = false;
  escribir(partes.aviso, traducible(clave));
}

/**
 * @param {Partes} partes
 * @param {Estado} estado
 * @param {import('./pintor.js').Geometria} geometria
 * @param {Fronteras} fronteras
 * @returns {Pintor}
 */
function crearPintorDe(partes, estado, geometria, fronteras) {
  const colores = coloresDe(partes.raiz);
  try {
    return crearPintor(partes.lienzo, geometria, colores);
  } catch (error) {
    if (!(error instanceof SinWebgl) || partes.lienzo.getContext('webgl')) {
      throw error;
    }
    let pintor;
    try {
      pintor = crearPintorPlano(partes.lienzo, geometria, colores, fronteras);
    } catch {
      throw error;
    }
    estado.plano = partes.lienzo;
    estado.vista = acotada(estado, estado.vista);
    partes.escena.dataset.vista = 'plana';
    partes.nota.hidden = false;
    console.info('Este navegador no ofrece WebGL: el globo se ve como un mapa plano.');
    return pintor;
  }
}

function esFalloEsperable(/** @type {unknown} */ error) {
  return [SinWebgl, RecursoSinCargar, FronterasInvalidas].some((Clase) => error instanceof Clase);
}

/**
 * @param {Globo} globo
 */
async function prepararDibujo({ partes, paises, estado, senal }) {
  const direcciones = direccionesDeLasBanderas(paises);
  const banderas = cargarBanderas(direcciones);
  try {
    const fronteras = await cargarFronteras();
    const { pixeles, indices } = mapaDeTerritorios(fronteras, MAPA.ancho, MAPA.alto);
    estado.mapa = { fronteras, indices };
    centrarEnElElegido(estado);
    ajustarLienzo(partes.lienzo);
    const geometria = { lineas: lineasDeFronteras(fronteras), mapa: pixeles, ...MAPA };
    estado.pintor = crearPintorDe(partes, estado, geometria, fronteras);
    estado.luces = lucesDe(paises, fronteras, codigoEnElMapa);
    ponerLuces(estado);
  } catch (error) {
    if (!esFalloEsperable(error)) {
      throw error;
    }
    console.warn('El globo no se puede dibujar; la lista y el panel siguen funcionando.', error);
    ocultarEscena(partes, error instanceof SinWebgl ? 'globo.sin-webgl' : 'globo.no-carga');
    return;
  }
  const alPerderla = () => ocultarEscena(partes, 'globo.sin-webgl');
  partes.lienzo.addEventListener('webglcontextlost', alPerderla, { once: true, signal: senal });
  pedirPintado(estado);
  void banderas.then((imagenes) => {
    if (estado.cerrado) {
      return;
    }
    if (imagenes.size < direcciones.size) {
      console.warn(
        `${direcciones.size - imagenes.size} banderas no han llegado: sus marcas llevan una luz en su lugar.`,
      );
    }
    if (estado.pintor?.ponerBanderas(imagenes)) {
      pedirPintado(estado);
    }
  });
  void cargarTierra().then(
    (imagen) => {
      if (estado.cerrado) {
        return;
      }
      estado.pintor?.ponerTierra(imagen);
      pedirPintado(estado);
    },
    (error) => console.warn('Sin la imagen de la Tierra: el globo sigue con el mar liso.', error),
  );
}

/** @param {readonly Territorio[]} paises */
function direccionesDeLasBanderas(paises) {
  return new Map(
    paises.flatMap(({ codigo }) => {
      const direccion = direccionDeLaBandera(codigo, { delJuego: true });
      return direccion ? [/** @type {const} */ ([codigo, direccion])] : [];
    }),
  );
}

/** @param {readonly Territorio[]} paises */
function elegidoAlAbrir(paises) {
  return (
    ELEGIDOS_AL_ABRIR.map((codigo) => paises.find((uno) => codigoEnElMapa(uno) === codigo)).find(
      (uno) => uno !== undefined,
    ) ?? null
  );
}

/**
 * @param {{ estado: Estado }} globo
 * @param {{ controlador: AbortController, observador: ResizeObserver, contenedor: HTMLElement }} abierto
 */
function soltar({ estado }, { controlador, observador, contenedor }) {
  estado.cerrado = true;
  controlador.abort();
  estado.ficha?.abort();
  observador.disconnect();
  estado.pintor?.liberar();
  contenedor.replaceChildren();
}

/** @param {readonly Territorio[]} paises @returns {Estado} */
function estadoAlAbrir(paises) {
  return {
    vista: { centro: CENTRO_SIN_CONTORNO, zoom: ZOOM.minimo },
    elegido: elegidoAlAbrir(paises),
    abridor: null,
    mapa: null,
    ficha: null,
    pintor: null,
    plano: null,
    luces: [],
    pintadoPendiente: false,
    cerrado: false,
  };
}

/**
 * @param {HTMLElement} contenedor
 * @param {unknown} datos
 * @param {{ nivel?: 2 | 3 | 4, alPintarFicha?: () => void }} [opciones]
 * @returns {Promise<{ cerrar: () => void }>}
 */
export async function abrirGlobo(contenedor, datos, { nivel = 3, alPintarFicha } = {}) {
  const leidos = leerDatosGlobales(datos);
  const paises = paisesConIa(leidos);
  const partes = crearPartes(contenedor, nivel);
  const controlador = new AbortController();
  const estado = estadoAlAbrir(paises);
  const globo = { partes, alPintarFicha, datos: leidos, paises, estado, senal: controlador.signal };
  repintar(globo);
  escuchar(partes, controlesDe(globo), controlador.signal);
  escucharSelector(
    partes.selector,
    {
      alElegir: (territorio) => elegir(globo, territorio, partes.selector.campo),
      alNoHaber: () => escribir(partes.estado, traducible('globo.selector.ninguno')),
    },
    controlador.signal,
  );
  const observador = new ResizeObserver(() => {
    ajustarLienzo(partes.lienzo);
    pedirPintado(estado);
  });
  observador.observe(partes.lienzo);
  alCambiarIdioma(
    () => {
      if (!estado.cerrado) {
        repintar(globo);
      }
    },
    { signal: controlador.signal },
  );
  const cerrar = () => soltar(globo, { controlador, observador, contenedor });
  try {
    await prepararDibujo(globo);
  } catch (error) {
    cerrar();
    throw error;
  }
  if (estado.elegido) {
    escribir(partes.estado, anuncio(estado.elegido));
  }
  return { cerrar };
}
