import { crear } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { escucharLaCarga } from '../motor-local/cliente.js';
import { escucharLaCopia, prepararPaqueteSinConexion } from '../paquete-sin-conexion.js';
import { traducible } from '../textos.js';
import {
  CIEN,
  copiaHecha,
  descargaRecibida,
  PORCENTAJE_DE_LA_COPIA,
  porcentajeDeLaPreparacion,
  reintentosDeLaCopia,
  umbralPasado,
} from './avance-de-la-preparacion.js';
import { textoDeLaEspera } from './conversacion.js';

/** @import { CopiaContada } from './avance-de-la-preparacion.js' */

const preparacion = {
  /** @type {CopiaContada | null} */
  copia: null,
  /** @type {Set<string>} */
  fases: new Set(),
  reintentando: false,
  comprobando: false,
  listo: false,
  detenida: false,
};
/** @type {Set<() => void>} */
const oyentes = new Set();
const MS_TRAMO_FINAL = 3000;
const MS_MAXIMO_AL_CIEN = 3000;
const MS_AL_CIEN_SI_YA_RESPONDIO = 2000;
const MS_ANTES_DE_COMPROBAR = 750;
const MS_SIN_DATOS_NUEVOS = 5000;
const PUNTOS_DE_COMPROBACION = 10;

function avisar() {
  for (const oyente of [...oyentes]) {
    oyente();
  }
}

const reintentarLaCopia = reintentosDeLaCopia({
  pedir: () => {
    prepararPaqueteSinConexion().catch(() => {});
  },
  enLinea: () => globalThis.navigator?.onLine !== false,
  alVolverLaRed: (pedir) => globalThis.addEventListener?.('online', pedir, { once: true }),
});

escucharLaCopia((avance) => {
  if (avance.archivos !== null) {
    preparacion.reintentando = false;
  }
  preparacion.copia =
    avance.archivos === null && preparacion.copia ? { ...preparacion.copia, completo: avance.completo } : avance;
  if (avance.archivos === null && !avance.completo && preparacion.listo) {
    reintentarLaCopia();
  }
  avisar();
});
escucharLaCarga((fase) => {
  preparacion.fases.add(fase);
  preparacion.reintentando = false;
  preparacion.detenida = false;
  avisar();
});

/**
 * @param {() => void} oyente
 * @returns {() => void}
 */
function alAvanzar(oyente) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

function copiandose() {
  const { copia } = preparacion;
  const esperada = copia?.primerAnalisis ?? copia;
  return Boolean(
    !preparacion.listo &&
      copia &&
      !copia.completo &&
      esperada?.archivos != null &&
      (esperada.guardados ?? 0) < esperada.archivos,
  );
}

/**
 * @param {() => void} alPararse
 */
export function vigilarElAvanceDeLaCopia(alPararse) {
  /** @type {number | null} */
  let anterior = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let reloj;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let aviso;
  /** @param {boolean} activa */
  const mostrarComprobacion = (activa) => {
    if (preparacion.comprobando !== activa) {
      preparacion.comprobando = activa;
      avisar();
    }
  };
  const parar = () => {
    clearTimeout(reloj);
    clearTimeout(aviso);
  };
  const medir = () => {
    if (!copiandose()) {
      parar();
      anterior = null;
      mostrarComprobacion(false);
      return;
    }
    const avance = descargaRecibida(preparacion);
    const lleganDatos = avance !== null && avance > (anterior ?? 0);
    anterior = avance;
    if (lleganDatos) {
      parar();
      mostrarComprobacion(false);
      aviso = setTimeout(() => mostrarComprobacion(true), MS_ANTES_DE_COMPROBAR);
      reloj = setTimeout(alPararse, MS_SIN_DATOS_NUEVOS);
    }
  };
  const dejar = alAvanzar(medir);
  medir();
  return () => {
    dejar();
    parar();
    mostrarComprobacion(false);
  };
}

/**
 * @param {() => void} alPreparar
 * @returns {() => void}
 */
export function alCopiarseElPaquete(alPreparar) {
  if (copiandose()) {
    alPreparar();
    return () => {};
  }
  const dejar = alAvanzar(() => {
    if (copiandose()) {
      dejar();
      alPreparar();
    }
  });
  return dejar;
}

export function anotarReintento() {
  if (!preparacion.listo) {
    preparacion.reintentando = true;
    avisar();
  }
}

export function detenerLaPreparacion() {
  if (!preparacion.listo && !preparacion.detenida) {
    preparacion.detenida = true;
    avisar();
  }
}

export function terminarLaPreparacion() {
  if (!preparacion.listo) {
    preparacion.listo = true;
    avisar();
  }
}

export function motorPreparado() {
  return preparacion.listo;
}

function crearDetalle() {
  const titulo = escribir(crear('p', { className: 'rc-preparacion-titulo' }), traducible('recorrido.local.preparando'));
  const linea = crear('p', { className: 'rc-preparacion-linea' });
  const barra = crear(
    'div',
    { className: 'rc-preparacion-barra', hidden: true },
    crear('span', { className: 'rc-preparacion-relleno' }),
    crear('span', { className: 'rc-preparacion-cifra' }),
  );
  barra.setAttribute('role', 'progressbar');
  barra.setAttribute('aria-valuemin', '0');
  barra.setAttribute('aria-valuemax', String(CIEN));
  escribirAtributo(barra, 'aria-label', traducible('recorrido.local.preparando.barra'));
  const anuncio = crear('p', { className: 'solo-lectores' });
  const estado = crear('div', { className: 'rc-preparacion' }, titulo, linea, barra, anuncio);
  return { estado, titulo, linea, barra, anuncio };
}

/** @param {HTMLElement} barra @param {number | null} porcentaje */
function pintarDescarga(barra, porcentaje) {
  barra.hidden = porcentaje === null;
  if (porcentaje === null) {
    barra.removeAttribute('aria-valuenow');
    return;
  }
  const cifra = String(Math.floor(porcentaje));
  if (barra.getAttribute('aria-valuenow') !== cifra) {
    barra.setAttribute('aria-valuenow', cifra);
  }
  barra.style.setProperty('--porcentaje-copia', String(porcentaje));
}

/** @param {HTMLElement} linea @param {string | null} detalle */
function pintarTextoDeLaDescarga(linea, detalle) {
  linea.hidden = detalle === null;
  if (detalle !== null && linea.dataset.texto !== detalle) {
    escribir(linea, traducible(detalle));
  }
}

/** @param {HTMLElement} linea @param {HTMLElement} barra @param {number} porcentaje */
function pintarComprobacion(linea, barra, porcentaje) {
  pintarTextoDeLaDescarga(linea, 'recorrido.local.preparando.comprobando');
  if (!barra.hasAttribute('data-comprobando')) {
    barra.dataset.comprobando = '';
    escribirAtributo(barra, 'aria-valuetext', traducible('recorrido.local.preparando.comprobando'));
    pintarDescarga(barra, porcentaje);
  }
}

/** @param {HTMLElement} barra */
function quitarComprobacionDeLaBarra(barra) {
  barra.removeAttribute('data-comprobando');
  barra.removeAttribute('aria-valuetext');
  barra.removeAttribute('data-texto-aria-valuetext');
}

/** @param {ReturnType<typeof crearDetalle>} detalle */
function seguirLaDescarga({ linea, barra, anuncio }) {
  let anunciado = 0;
  let minimoVisible = 0;
  return () => {
    const porcentaje = porcentajeDeLaPreparacion(preparacion);
    if (preparacion.comprobando && porcentaje !== null) {
      pintarComprobacion(linea, barra, Math.max(minimoVisible, porcentaje + PUNTOS_DE_COMPROBACION));
      return;
    }
    if (barra.hasAttribute('data-comprobando')) {
      minimoVisible = Number(getComputedStyle(barra).getPropertyValue('--porcentaje-copia'));
      quitarComprobacionDeLaBarra(barra);
    }
    pintarTextoDeLaDescarga(linea, porcentaje === null ? null : 'recorrido.local.preparando.descarga');
    pintarDescarga(barra, porcentaje === null ? null : Math.max(minimoVisible, porcentaje));
    const umbral = umbralPasado(anunciado, porcentaje ?? anunciado);
    if (umbral !== null) {
      anunciado = umbral;
      escribir(anuncio, traducible('recorrido.local.preparando.anuncio', { porcentaje: umbral }));
    }
  };
}

/** @param {HTMLElement} barra @param {() => void} alLlenarse */
function animarTramoFinal(barra, alLlenarse) {
  const partida = barra.hidden
    ? PORCENTAJE_DE_LA_COPIA
    : Number(getComputedStyle(barra).getPropertyValue('--porcentaje-copia'));
  quitarComprobacionDeLaBarra(barra);
  const desde = performance.now();
  const dibujar = () => {
    if (!barra.isConnected) {
      return;
    }
    const fraccion = (performance.now() - desde) / MS_TRAMO_FINAL;
    if (fraccion >= 1) {
      alLlenarse();
    } else {
      pintarDescarga(barra, partida + (CIEN - partida) * fraccion);
      cuadro = requestAnimationFrame(dibujar);
    }
  };
  let cuadro = requestAnimationFrame(dibujar);
  return () => cancelAnimationFrame(cuadro);
}

/** @param {ReturnType<typeof crearDetalle>} detalle @param {() => void} retirar */
function seguirElCalculo({ estado, titulo, linea, barra, anuncio }, retirar) {
  let alcanzoElCien = false;
  let detener = () => {};
  const mostrarElCien = () => {
    alcanzoElCien = true;
    if (!preparacion.listo) {
      pintarTextoDeLaDescarga(linea, 'recorrido.local.preparando.calculando');
    }
    pintarDescarga(barra, CIEN);
    const plazo = preparacion.listo ? MS_AL_CIEN_SI_YA_RESPONDIO : MS_MAXIMO_AL_CIEN;
    const reloj = setTimeout(() => {
      if (preparacion.listo) {
        retirar();
      } else {
        pintarDescarga(barra, null);
      }
    }, plazo);
    detener = () => clearTimeout(reloj);
  };
  return {
    pintar() {
      const fase = alcanzoElCien ? 'recorrido.local.preparando.calculando' : 'recorrido.local.preparando.fase.ia';
      pintarTextoDeLaDescarga(linea, fase);
      if (estado.dataset.estado !== 'calculando') {
        detener = animarTramoFinal(barra, mostrarElCien);
        estado.dataset.estado = 'calculando';
      }
    },
    completar() {
      const calculando = estado.dataset.estado === 'calculando';
      estado.dataset.estado = 'completa';
      titulo.hidden = true;
      linea.hidden = true;
      escribir(anuncio, traducible('recorrido.local.preparando.anuncio-listo'));
      if (!calculando) {
        mostrarElCien();
      } else if (alcanzoElCien && barra.hidden) {
        retirar();
      }
    },
    detener: () => detener(),
  };
}

/**
 * @param {HTMLElement} pensamiento
 */
export function mostrarLaPreparacion(pensamiento) {
  const texto = textoDeLaEspera();
  if (!texto) {
    return undefined;
  }
  const detalle = crearDetalle();
  const { estado, linea } = detalle;
  pensamiento.hidden = false;
  pensamiento.querySelector('.rc-pensamiento-cuerpo > div')?.prepend(estado);
  const retirar = () => {
    dejar();
    calculo.detener();
    estado.remove();
  };
  const calculo = seguirElCalculo(detalle, retirar);
  const pintarDescargaActual = seguirLaDescarga(detalle);
  const pintar = () => {
    if (preparacion.detenida || !texto.isConnected) {
      retirar();
    } else if (preparacion.listo) {
      dejar();
      calculo.completar();
    } else if (preparacion.reintentando) {
      pintarTextoDeLaDescarga(linea, 'recorrido.local.preparando.fase.reintento');
    } else if (copiaHecha(preparacion) === 1) {
      calculo.pintar();
    } else {
      pintarDescargaActual();
    }
  };
  const dejar = alAvanzar(pintar);
  pintar();
  return () => {
    if (estado.dataset.estado !== 'completa') {
      retirar();
    }
  };
}
