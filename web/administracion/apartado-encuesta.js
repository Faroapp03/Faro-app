import { portalActivo } from '../scripts/salir-portal.js';
import { crearVistaEncuesta } from './vista-encuesta.js';
import { crearVistaEncuestaAbierta } from './vista-encuesta-abierta.js';
import { crearVistaEncuestaVisibilidad } from './vista-encuesta-visibilidad.js';

/** @typedef {import('./cliente.js').EstadoClientePanel} EstadoClientePanel */
/** @typedef {import('../scripts/secciones-contrato.js').PoliticaSecciones} PoliticaSecciones */
/** @typedef {ReturnType<typeof import('./cliente.js').crearClientePanel>} ClientePanel */
/**
 * @typedef {object} PiezasEncuesta
 * @property {() => ClientePanel} cliente
 * @property {HTMLElement} contenedor
 * @property {(anterior: PoliticaSecciones, politica: PoliticaSecciones) => void} cambiarSecciones
 */

const SIN_SESION = Object.freeze({ estado: /** @type {const} */ ('cerrada'), aviso: null });

/** @param {PiezasEncuesta} piezas */
export function crearApartadoEncuesta({ cliente, contenedor, cambiarSecciones }) {
  /** @type {PoliticaSecciones|null} */
  let confirmada = null;
  const visibilidad = crearVistaEncuestaVisibilidad({
    contenedor,
    cambiarSecciones: (politica) => confirmada && cambiarSecciones(confirmada, politica),
  });
  const encuesta = crearVistaEncuesta({
    portalActivo: () => portalActivo(true),
    consultar: (ronda) => cliente().consultarEncuesta(ronda),
    abrirRonda: (nombre) => cliente().abrirRondaEncuesta(nombre),
    cerrar: () => cliente().cerrarEncuesta(),
    crearLote: (pedido) => cliente().crearLoteEncuesta(pedido),
    alLeer: (resultados) => visibilidad.mostrarRonda(resultados),
  });
  const abierta = crearVistaEncuestaAbierta(cliente, contenedor);
  return {
    /** @param {EstadoClientePanel} estado @param {boolean} sinConexion */
    mostrar(estado, sinConexion) {
      confirmada = estado.estado === 'activa' ? (estado.secciones?.secciones ?? null) : null;
      encuesta.mostrar(estado, sinConexion);
      abierta.mostrar(estado, sinConexion);
      visibilidad.mostrar(estado, sinConexion);
    },
    retirar() {
      confirmada = null;
      encuesta.retirar();
      abierta.retirar();
      visibilidad.mostrar(SIN_SESION, true);
    },
    traducir() {
      encuesta.traducir();
      abierta.traducir();
      visibilidad.traducir();
    },
  };
}
