import { texto } from '../scripts/textos.js';
import { leerBienvenida, leerRegistro } from './contrato-sesion-unica.js';
import { pintarSinPermiso } from './vista-administradores.js';
import {
  AVISO_CIERRE_MS,
  anadirIdApertura,
  avisoDeFin,
  mostrarApertura,
  pintarBanda,
  pintarBienvenida,
  pintarRegistro,
} from './vista-sesion-unica.js';

/** @typedef {import('./cliente.js').EstadoClientePanel} EstadoClientePanel */
/** @typedef {import('./contrato-sesion-unica.js').BienvenidaPanel} BienvenidaPanel */
/** @typedef {import('./contrato-sesion-unica.js').FilaRegistroPanel} FilaRegistroPanel */
/**
 * @typedef {object} PiezasSesion
 * @property {() => Pick<ReturnType<typeof import('./cliente.js').crearClientePanel>, 'leerSesionUnica'|'mantener'|'cerrar'>} cliente
 * @property {(retomar: boolean) => void} abrir
 * @property {{ bienvenida: HTMLElement, barra: HTMLElement, armazon: HTMLElement, registro: HTMLElement }} destinos
 * @property {(filas: readonly FilaRegistroPanel[] | null) => void} alRegistro
 * @property {() => void} alEntrar
 */

const APERTURA_MS = 1400;
const INACTIVAS_CON_FIN = new Set(['cerrada', 'caducada', 'sustituida']);
const SIN_PERMISO = new Set(['no_es_administrador', 'segundo_factor_requerido']);
const MARCA_PESTANA = 'faro-panel-sesion-de-esta-pestana';

/** @returns {Storage|null} */
function almacenDePestana() {
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}
/** @param {string|null} idSesion */
function anotarMarca(idSesion) {
  const almacen = almacenDePestana();
  if (idSesion === null) {
    almacen?.removeItem(MARCA_PESTANA);
  } else {
    almacen?.setItem(MARCA_PESTANA, idSesion);
  }
}
/** @param {unknown} error @returns {string|null} */
function avisoDe(error) {
  return error !== null && typeof error === 'object' && 'aviso' in error && typeof error.aviso === 'string'
    ? error.aviso
    : null;
}

/** @param {EstadoClientePanel} estado @param {number} limite @param {number} ahora */
function finDeSesion(estado, limite, ahora) {
  if (estado.estado === 'caducada') {
    return ahora >= limite ? 'duracion' : 'inactividad';
  }
  return estado.estado === 'sustituida' ? 'sustituida' : 'cerrada';
}
/** @param {unknown} error */
function textoDeFallo(error) {
  return texto(
    avisoDe(error) === 'correo_no_verificado' ? 'panel.sesion-unica.sin-correo' : 'panel.sesion-unica.sin-bienvenida',
  );
}

class SesionPanel {
  /** @param {PiezasSesion} piezas */
  constructor(piezas) {
    this.piezas = piezas;
    this.reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    /** @type {BienvenidaPanel | null} */
    this.bienvenida = null;
    /** @type {string | null} */
    this.avisoBienvenida = null;
    /** @type {string | null} */
    this.idSesion = null;
    this.abierta = false;
    this.limite = 0;
    this.firmaBanda = '';
    /** @type {string | null} */
    this.falloBienvenida = null;
    /** @type {string | null} */
    this.sinPermiso = null;
    this.recargaAtendida = false;
  }
  async consultarBienvenida() {
    try {
      this.bienvenida = leerBienvenida(await this.piezas.cliente().leerSesionUnica('sesion/bienvenida'));
      this.falloBienvenida = null;
      this.sinPermiso = null;
    } catch (error) {
      this.bienvenida = null;
      this.falloBienvenida = textoDeFallo(error);
      const aviso = avisoDe(error);
      this.sinPermiso = aviso !== null && SIN_PERMISO.has(aviso) ? aviso : null;
    }
    const propia = this.bienvenida?.ocupacion?.propia ? this.bienvenida.ocupacion.idSesion : null;
    if (this.abierta) {
      this.idSesion = propia ?? this.idSesion;
      anotarMarca(this.idSesion);
      this.firmaBanda = '';
      return;
    }
    this.alternar(false);
    this.pintarBienvenida();
    if (this.esRecargaDeEstaPestana()) {
      this.piezas.abrir(true);
    }
  }
  esRecargaDeEstaPestana() {
    const primera = !this.recargaAtendida;
    this.recargaAtendida = true;
    const ocupacion = this.bienvenida?.ocupacion;
    return (
      primera &&
      ocupacion?.propia === true &&
      ocupacion.idEntrada === this.bienvenida?.idEntrada &&
      ocupacion.idSesion !== null &&
      ocupacion.idSesion === almacenDePestana()?.getItem(MARCA_PESTANA)
    );
  }
  pintarBienvenida() {
    const { bienvenida: destino } = this.piezas.destinos;
    if (this.sinPermiso !== null) {
      pintarSinPermiso(destino, { error: this.sinPermiso });
      return;
    }
    if (this.bienvenida === null) {
      const nota = document.createElement('p');
      nota.className = 'sesion-unica-aviso';
      nota.setAttribute('role', 'status');
      nota.textContent = this.falloBienvenida ?? texto('panel.sesion-unica.consultando');
      destino.replaceChildren(nota);
      return;
    }
    const { accion } = pintarBienvenida(destino, this.bienvenida, this.avisoBienvenida);
    accion?.addEventListener('click', () => {
      this.avisoBienvenida = null;
      this.piezas.abrir(accion.getAttribute('data-accion') === 'retomar');
    });
  }
  /** @param {boolean} enPanel */
  alternar(enPanel) {
    const { bienvenida, armazon, barra } = this.piezas.destinos;
    bienvenida.hidden = enPanel;
    armazon.hidden = !enPanel;
    if (!enPanel) {
      barra.replaceChildren();
      this.firmaBanda = '';
    }
  }
  /** @param {Extract<EstadoClientePanel,{estado:'activa'}>} estado */
  entrar(estado) {
    this.abierta = true;
    this.limite = estado.sesion.caducaAbsolutaEn;
    const confirmacion = this.reducido ? null : mostrarApertura(this.piezas.destinos.bienvenida, false);
    void this.consultarBienvenida().then(() => {
      if (confirmacion !== null && this.idSesion !== null) {
        anadirIdApertura(confirmacion, this.idSesion);
      }
    });
    if (confirmacion === null) {
      this.mostrarPanel();
      return;
    }
    window.setTimeout(() => this.mostrarPanel(), APERTURA_MS);
  }
  mostrarPanel() {
    if (!this.abierta) {
      return;
    }
    this.alternar(true);
    this.piezas.alEntrar();
    void this.consultarRegistro();
  }
  /** @param {EstadoClientePanel} estado */
  salir(estado) {
    this.abierta = false;
    this.idSesion = null;
    anotarMarca(null);
    this.avisoBienvenida = INACTIVAS_CON_FIN.has(estado.estado)
      ? avisoDeFin(finDeSesion(estado, this.limite, Date.now()), Date.now())
      : null;
    this.alternar(false);
    void this.consultarBienvenida();
  }
  /** @param {Extract<EstadoClientePanel,{estado:'activa'}>} estado */
  pintarBanda(estado) {
    if (this.idSesion === null || this.bienvenida === null) {
      return;
    }
    const datos = { ...this.bienvenida, idSesion: this.idSesion, sesion: estado.sesion };
    const ahora = Date.now();
    const avisar = ahora >= estado.sesion.caducaPorInactividadEn - AVISO_CIERRE_MS;
    const firma = JSON.stringify([this.idSesion, estado.sesion, avisar]);
    if (firma === this.firmaBanda) {
      return;
    }
    this.firmaBanda = firma;
    const { cerrar, seguir } = pintarBanda(this.piezas.destinos.barra, datos, ahora);
    cerrar.addEventListener('click', () => void this.piezas.cliente().cerrar());
    seguir?.addEventListener('click', () => void this.piezas.cliente().mantener());
  }
  /** @param {EstadoClientePanel} estado */
  mostrar(estado) {
    if (estado.estado === 'activa') {
      if (!this.abierta) {
        this.entrar(estado);
      }
      this.limite = estado.sesion.caducaAbsolutaEn;
      this.pintarBanda(estado);
      return;
    }
    if (this.abierta && estado.estado !== 'desconectada' && estado.estado !== 'cargando') {
      this.salir(estado);
    } else if (!this.abierta && estado.estado === 'error' && estado.aviso === 'panel_ocupado') {
      void this.consultarBienvenida();
    }
  }
  async consultarRegistro() {
    const { registro } = this.piezas.destinos;
    try {
      const filas = leerRegistro(await this.piezas.cliente().leerSesionUnica('sesion/registro'));
      pintarRegistro(registro, filas);
      this.piezas.alRegistro(filas);
    } catch {
      const nota = document.createElement('p');
      nota.className = 'sesion-unica-registro-vacio';
      nota.textContent = texto('panel.sesion-unica.registro.no-leido');
      registro.replaceChildren(nota);
      this.piezas.alRegistro(null);
    }
  }
  traducir() {
    this.firmaBanda = '';
    if (!this.abierta) {
      this.pintarBienvenida();
    }
  }
}

/** @param {PiezasSesion} piezas */
export function crearSesionPanel(piezas) {
  return new SesionPanel(piezas);
}
