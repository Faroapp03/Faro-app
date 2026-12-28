import { crear, PaginaIncompleta } from './dom.js';
import { escribir } from './idioma.js';
import { traducible } from './textos.js';

/** @import { Parte } from './textos.js' */

const CLASE_ACTIVAS = 'etapas--activas';
const CLASE_ACTUAL = 'etapa--actual';
const ENCABEZADOS = 'h2, h3, h4, h5, h6';
const MINIMO_DE_ETAPAS = 2;
const CLAVE_PASO = 'comun.etapas.paso';
const CLAVE_ROTULO = 'comun.etapas.rotulo';
const CLAVE_VISTA = 'comun.etapas.vista';
const CLAVE_SEGMENTO = 'comun.etapas.segmento';
const SEGMENTOS = 'segmentos';

/**
 * @typedef {Object} Etapa
 * @property {HTMLElement} etapa
 * @property {HTMLElement} enlace
 * @property {HTMLElement} titulo
 * @property {HTMLElement | null} aviso
 */

/**
 * @param {HTMLElement} contenedor
 * @returns {boolean}
 */
function esDeSegmentos(contenedor) {
  const variante = contenedor.dataset.etapas ?? '';
  if (variante !== '' && variante !== SEGMENTOS) {
    throw new PaginaIncompleta(`Las etapas no tienen la variante «${variante}»`);
  }
  return variante === SEGMENTOS;
}

/**
 * @param {HTMLElement} contenedor
 * @param {boolean} segmentos
 * @returns {{ barra: HTMLElement, etapas: Omit<Etapa, 'aviso'>[] }}
 */
function leerEtapas(contenedor, segmentos) {
  if (segmentos && contenedor.querySelector('[data-etapas-controles]')) {
    throw new PaginaIncompleta('Los segmentos no llevan controles al pie');
  }
  const barra = contenedor.querySelector('[data-etapas-barra]');
  if (!(barra instanceof HTMLElement)) {
    throw new PaginaIncompleta('Las etapas no tienen su barra [data-etapas-barra]');
  }
  const etapas = [...contenedor.children].filter(
    (hijo) => hijo instanceof HTMLElement && hijo.hasAttribute('data-etapa'),
  );
  const enlaces = [...barra.querySelectorAll('a')];
  if (etapas.length < MINIMO_DE_ETAPAS || enlaces.length !== etapas.length) {
    throw new PaginaIncompleta(`Hay ${etapas.length} etapas y ${enlaces.length} enlaces en su barra`);
  }
  return {
    barra,
    etapas: etapas.map((etapa, posicion) => {
      const enlace = enlaces[posicion];
      const titulo = etapa.querySelector(ENCABEZADOS);
      if (!(etapa instanceof HTMLElement) || !etapa.id || !(enlace instanceof HTMLElement)) {
        throw new PaginaIncompleta(`La etapa ${posicion + 1} no tiene id o enlace`);
      }
      if (enlace.getAttribute('href') !== `#${etapa.id}`) {
        throw new PaginaIncompleta(`El enlace ${posicion + 1} de la barra no lleva a #${etapa.id}`);
      }
      if (!(titulo instanceof HTMLElement)) {
        throw new PaginaIncompleta(`La etapa #${etapa.id} no tiene título`);
      }
      return { etapa, enlace, titulo };
    }),
  };
}

/**
 * @param {string} fragmento
 * @returns {string}
 */
function descifrado(fragmento) {
  try {
    return decodeURIComponent(fragmento);
  } catch (error) {
    if (error instanceof URIError) {
      return fragmento;
    }
    throw error;
  }
}

/**
 * @param {string} fragmento
 * @returns {HTMLElement | null}
 */
function elementoDelFragmento(fragmento) {
  const literal = fragmento.replace(/^#/, '');
  if (!literal) {
    return null;
  }
  const elemento = document.getElementById(literal) ?? document.getElementById(descifrado(literal));
  return elemento instanceof HTMLElement ? elemento : null;
}

/**
 * @typedef {Object} Recorrido
 * @property {HTMLElement} contenedor
 * @property {boolean} segmentos
 * @property {Etapa[]} etapas
 * @property {HTMLElement | null} estado
 * @property {HTMLElement | null} rotulo
 * @property {HTMLElement} anuncio
 * @property {string} clavePaso
 * @property {string} claveRotulo
 * @property {Set<number>} vistas
 * @property {number} actual
 * @property {number} inicial
 * @property {string} atendido
 * @property {number | null} vistaAlVolver
 */
/**
 * @typedef {{ posicion: number, destino: HTMLElement | null }} Lugar
 */

/**
 * @param {Recorrido} recorrido
 * @param {string} fragmento
 * @returns {Lugar | null}
 */
function lugarDe({ etapas, inicial }, fragmento) {
  const destino = elementoDelFragmento(fragmento);
  if (!destino) {
    return { posicion: inicial, destino: null };
  }
  const posicion = etapas.findIndex(({ etapa }) => etapa.contains(destino));
  return posicion === -1 ? null : { posicion, destino };
}

/**
 * @param {Recorrido} recorrido
 * @param {Lugar} lugar
 * @returns {boolean}
 */
function esInterior({ etapas }, { posicion, destino }) {
  return destino !== null && destino !== etapas[posicion]?.etapa;
}

/**
 * @param {HTMLElement} enlace
 * @returns {Parte}
 */
function nombreDelPaso(enlace) {
  const nombre = enlace.querySelector('.etapas-nombre');
  if (!(nombre instanceof HTMLElement)) {
    return '';
  }
  return nombre.dataset.texto ? traducible(nombre.dataset.texto) : (nombre.textContent ?? '');
}

/**
 * @param {Recorrido} recorrido
 * @param {number} posicion
 * @returns {Parte}
 */
function textoDelPaso({ etapas, segmentos, clavePaso }, posicion) {
  const enlace = etapas[posicion]?.enlace;
  const valores = { numero: posicion + 1, total: etapas.length, nombre: enlace ? nombreDelPaso(enlace) : '' };
  return traducible(segmentos ? CLAVE_SEGMENTO : clavePaso, valores);
}

/**
 * @param {HTMLElement} enlace
 * @param {HTMLElement} aviso
 * @param {boolean} yaVista
 */
function marcarVista(enlace, aviso, yaVista) {
  if (yaVista) {
    enlace.setAttribute('data-vista', '');
  } else {
    enlace.removeAttribute('data-vista');
  }
  aviso.hidden = !yaVista;
}

/**
 * @param {Recorrido} recorrido
 * @param {number} posicion
 */
function mostrar(recorrido, posicion) {
  recorrido.actual = posicion;
  recorrido.vistas.add(posicion);
  for (const [otra, { etapa, enlace, aviso }] of recorrido.etapas.entries()) {
    const esLaActual = otra === posicion;
    etapa.classList.toggle(CLASE_ACTUAL, esLaActual);
    if (esLaActual) {
      enlace.setAttribute('aria-current', recorrido.segmentos ? 'true' : 'step');
    } else {
      enlace.removeAttribute('aria-current');
    }
    if (aviso) {
      marcarVista(enlace, aviso, recorrido.vistas.has(otra) && !esLaActual);
    }
  }
  if (recorrido.rotulo) {
    const valores = { numero: posicion + 1, total: recorrido.etapas.length };
    escribir(recorrido.rotulo, traducible(recorrido.claveRotulo, valores));
  }
  if (recorrido.estado) {
    escribir(recorrido.estado, textoDelPaso(recorrido, posicion));
  }
}

/**
 * @param {Recorrido} recorrido
 * @param {number} posicion
 */
function mostrarEnSitio(recorrido, posicion) {
  mostrar(recorrido, posicion);
  escribir(recorrido.anuncio, textoDelPaso(recorrido, posicion));
}

/**
 * @param {Recorrido} recorrido
 * @param {number} posicion
 */
function irAlPrincipio(recorrido, posicion) {
  mostrar(recorrido, posicion);
  const menosMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  recorrido.contenedor.scrollIntoView({ block: 'start', behavior: menosMovimiento ? 'instant' : 'smooth' });
  recorrido.etapas[posicion]?.titulo.focus({ preventScroll: true });
}

/**
 * @param {Recorrido} recorrido
 * @param {number} posicion
 */
function apuntarEnLaHistoria(recorrido, posicion) {
  const fragmento = `#${recorrido.etapas[posicion]?.etapa.id}`;
  if (location.hash !== fragmento) {
    history.pushState(null, '', fragmento);
  }
  recorrido.atendido = fragmento;
}

/**
 * @param {MouseEvent} evento
 * @returns {boolean}
 */
function esClicAparte(evento) {
  return evento.button > 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey;
}

/**
 * @param {Recorrido} recorrido
 */
function alCambiarElFragmento(recorrido) {
  if (location.hash === recorrido.atendido) {
    if (recorrido.vistaAlVolver !== null) {
      window.scrollTo({ top: recorrido.vistaAlVolver, behavior: 'instant' });
      recorrido.vistaAlVolver = null;
    }
    return;
  }
  recorrido.vistaAlVolver = null;
  recorrido.atendido = location.hash;
  const lugar = lugarDe(recorrido, location.hash);
  if (!lugar) {
    return;
  }
  if (!esInterior(recorrido, lugar)) {
    irAlPrincipio(recorrido, lugar.posicion);
  } else if (lugar.posicion !== recorrido.actual) {
    mostrar(recorrido, lugar.posicion);
    lugar.destino?.scrollIntoView({ block: 'start' });
  }
}

/**
 * @param {Recorrido} recorrido
 */
function alVolverEnLaHistoria(recorrido) {
  recorrido.vistaAlVolver = null;
  recorrido.atendido = location.hash;
  const lugar = lugarDe(recorrido, location.hash);
  if (!lugar || lugar.posicion === recorrido.actual) {
    return;
  }
  const vista = window.scrollY;
  mostrarEnSitio(recorrido, lugar.posicion);
  if (esInterior(recorrido, lugar)) {
    lugar.destino?.scrollIntoView({ block: 'start' });
  } else {
    recorrido.vistaAlVolver = vista;
  }
}

/**
 * @param {Recorrido} recorrido
 * @param {number} posicion
 * @param {MouseEvent} evento
 */
function alPulsarUnPaso(recorrido, posicion, evento) {
  if (evento.defaultPrevented || esClicAparte(evento)) {
    return;
  }
  evento.preventDefault();
  if (posicion === recorrido.actual) {
    return;
  }
  apuntarEnLaHistoria(recorrido, posicion);
  mostrarEnSitio(recorrido, posicion);
  if (evento.detail === 0) {
    recorrido.etapas[posicion]?.enlace.focus({ preventScroll: true });
  }
}

/**
 * @param {Recorrido} recorrido
 * @param {number} posicion
 * @param {MouseEvent} evento
 */
function alPulsarUnControl(recorrido, posicion, evento) {
  if (evento.defaultPrevented || esClicAparte(evento)) {
    return;
  }
  evento.preventDefault();
  apuntarEnLaHistoria(recorrido, posicion);
  irAlPrincipio(recorrido, posicion);
}

/**
 * @param {Omit<Etapa, 'aviso'>[]} leidas
 * @param {boolean} segmentos
 * @returns {Etapa[]}
 */
function prepararEtapas(leidas, segmentos) {
  return leidas.map((leida) => {
    let aviso = null;
    if (!segmentos) {
      aviso = escribir(crear('span', { className: 'solo-lectores', hidden: true }), traducible(CLAVE_VISTA));
      leida.enlace.append(aviso);
    }
    if (!leida.titulo.hasAttribute('tabindex')) {
      leida.titulo.setAttribute('tabindex', '-1');
    }
    return { ...leida, aviso };
  });
}

/**
 * @param {HTMLElement} contenedor
 * @param {Omit<Etapa, 'aviso'>[]} etapas
 * @returns {number}
 */
function posicionInicial(contenedor, etapas) {
  const id = contenedor.dataset.etapasInicial;
  if (id === undefined) {
    return 0;
  }
  const posicion = etapas.findIndex(({ etapa }) => etapa.id === id);
  if (posicion === -1) {
    throw new PaginaIncompleta(`data-etapas-inicial lleva a «${id}», que no es ninguna etapa`);
  }
  return posicion;
}

/**
 * @param {HTMLElement} contenedor
 * @returns {{ clavePaso: string, claveRotulo: string }}
 */
function clavesDeLaPagina({ dataset }) {
  return { clavePaso: dataset.etapasClavePaso || CLAVE_PASO, claveRotulo: dataset.etapasClaveRotulo || CLAVE_ROTULO };
}

/**
 * @param {Recorrido} recorrido
 */
function escuchar(recorrido) {
  window.addEventListener('popstate', () => alVolverEnLaHistoria(recorrido));
  window.addEventListener('hashchange', () => alCambiarElFragmento(recorrido));
  for (const [posicion, { enlace }] of recorrido.etapas.entries()) {
    enlace.addEventListener('click', (evento) => alPulsarUnPaso(recorrido, posicion, evento));
  }
  for (const controles of recorrido.contenedor.querySelectorAll('[data-etapas-controles]')) {
    for (const enlace of controles.querySelectorAll('a')) {
      const posicion = recorrido.etapas.findIndex(({ etapa }) => enlace.getAttribute('href') === `#${etapa.id}`);
      if (posicion !== -1) {
        enlace.addEventListener('click', (evento) => alPulsarUnControl(recorrido, posicion, evento));
      }
    }
  }
}

/**
 * @param {HTMLElement} contenedor
 * @param {HTMLElement} barra
 */
function activarControles(contenedor, barra) {
  contenedor.classList.add(CLASE_ACTIVAS);
  barra.hidden = false;
  for (const controles of contenedor.querySelectorAll('[data-etapas-controles]')) {
    if (controles instanceof HTMLElement) {
      controles.hidden = false;
    }
  }
}

/**
 * @param {Recorrido} recorrido
 * @param {Lugar} inicial
 */
function llevarAlDestino(recorrido, inicial) {
  if (esInterior(recorrido, inicial)) {
    inicial.destino?.scrollIntoView({ block: 'start' });
  } else if (inicial.destino) {
    recorrido.contenedor.scrollIntoView({ block: 'start' });
  }
}

function iniciarEtapas() {
  const contenedores = [...document.querySelectorAll('[data-etapas]')];
  if (!contenedores.length) {
    return;
  }
  const [contenedor] = contenedores;
  if (contenedores.length > 1 || !(contenedor instanceof HTMLElement)) {
    throw new PaginaIncompleta('Una página admite un solo contenedor de etapas');
  }
  const segmentos = esDeSegmentos(contenedor);
  const { barra, etapas } = leerEtapas(contenedor, segmentos);
  const estado = barra.querySelector('[data-etapas-estado]');
  const rotulo = barra.querySelector('[data-etapas-rotulo]');
  /** @type {Recorrido} */
  const recorrido = {
    contenedor,
    segmentos,
    etapas: prepararEtapas(etapas, segmentos),
    estado: estado instanceof HTMLElement ? estado : null,
    rotulo: !segmentos && rotulo instanceof HTMLElement ? rotulo : null,
    anuncio: crear('p', { className: 'solo-lectores' }),
    ...clavesDeLaPagina(contenedor),
    vistas: new Set(),
    actual: 0,
    inicial: posicionInicial(contenedor, etapas),
    atendido: location.hash,
    vistaAlVolver: null,
  };
  recorrido.anuncio.setAttribute('aria-live', 'polite');
  recorrido.anuncio.setAttribute('aria-atomic', 'true');
  barra.append(recorrido.anuncio);
  const inicial = lugarDe(recorrido, location.hash) ?? { posicion: recorrido.inicial, destino: null };
  mostrar(recorrido, inicial.posicion);
  activarControles(contenedor, barra);
  escuchar(recorrido);
  llevarAlDestino(recorrido, inicial);
  if (contenedor.hasAttribute('data-etapas-paginas') && !segmentos) {
    import('./etapas-paginas.js');
  }
}

iniciarEtapas();
