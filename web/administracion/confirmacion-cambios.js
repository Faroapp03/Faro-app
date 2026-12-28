import { texto } from '../scripts/textos.js';

/** @typedef {import('../scripts/secciones-contrato.js').PoliticaSecciones} PoliticaSecciones */
/** @typedef {import('../../src/administracion/controles.ts').PoliticaControles} PoliticaControles */

/** @param {string[]} lineas */
function pregunta(lineas) {
  return [texto('panel.confirmar.intro'), ...lineas.map((l) => `• ${l}`), texto('panel.confirmar.pregunta')].join('\n');
}

/**
 * @param {string|null} resumen
 */
export function confirmarCambio(resumen) {
  return resumen === null || window.confirm(resumen);
}
const CLAVE_DE_SECCION = Object.freeze({
  'entender-ia': 'panel.seccion.ia',
  'que-es-faro': 'panel.seccion.faro',
  recorrido: 'panel.seccion.recorrido',
  cursos: 'panel.seccion.cursos',
  biblioteca: 'panel.seccion.biblioteca',
  'datos-globales': 'panel.seccion.globales',
  doctor: 'panel.seccion.doctor',
  encuesta: 'panel.seccion.encuesta',
});
const EFECTO_DE_SECCION = Object.freeze({
  recorrido: 'panel.confirmar.recorrido',
  encuesta: 'panel.confirmar.encuesta',
});
/** @param {string} id */
export function nombreDeSeccion(id) {
  const clave = /** @type {Record<string,string>} */ (CLAVE_DE_SECCION)[id];
  return clave ? texto(clave) : id;
}
/**
 * @param {string} id
 * @param {boolean} abierta
 */
function lineaDeSeccion(id, abierta) {
  const sentido = abierta ? 'abrir' : 'cerrar';
  const clave = /** @type {Record<string,string>} */ (EFECTO_DE_SECCION)[id];
  const efecto = clave ? ` ${texto(`${clave}.${sentido}`)}` : '';
  return texto(`panel.confirmar.seccion.${sentido}`, { nombre: nombreDeSeccion(id), efecto });
}
/**
 * @param {Readonly<Record<string,boolean>>} confirmadas
 * @param {Readonly<Record<string,boolean>>} elegidas
 */
export function resumenCambioSecciones(confirmadas, elegidas) {
  const lineas = Object.entries(elegidas)
    .filter(([id, abierta]) => confirmadas[id] !== abierta)
    .map(([id, abierta]) => lineaDeSeccion(id, abierta));
  if (!lineas.length) {
    return null;
  }
  return pregunta([...lineas, texto('panel.confirmar.sin-conexion')]);
}

/**
 * @param {import('./cliente.js').EstadoClientePanel|null} estado
 * @param {PoliticaControles} elegidos
 */
export function resumenCambioControles(estado, elegidos) {
  if (estado?.estado !== 'activa') {
    return null;
  }
  const confirmados = estado.controles;
  const lineas = [];
  if (confirmados.api !== elegidos.api) {
    lineas.push(texto(elegidos.api === 'habilitada' ? 'panel.confirmar.api.encender' : 'panel.confirmar.api.apagar'));
  }
  for (const id of /** @type {const} */ (['mcp', 'a2a'])) {
    if (confirmados[id] !== elegidos[id]) {
      lineas.push(texto(`panel.confirmar.${id}.${elegidos[id] ? 'encender' : 'apagar'}`));
    }
  }
  if (!lineas.length) {
    return null;
  }
  return pregunta([...lineas, texto('panel.confirmar.web-sigue')]);
}
