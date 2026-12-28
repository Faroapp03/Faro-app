import './catalogo.js';
import { BASE, urlDe } from './catalogo.js';
import {
  CSP_DE_LAS_PAGINAS,
  claveDeCopia,
  consultarAutoridadSecciones,
  PAGINAS_DEL_SERVICIO,
  rutaFueraDeLaCopia,
  seccionDeLaRuta,
} from './politica.js';

const COPIA_SECCIONES = `faro-secciones-v3:${BASE.href}`;
const URL_SECCIONES = urlDe('secciones-v3.json');
const PLAZO_SECCIONES_MS = 3000;
const HTTP_SECCIONES = { correcto: 200, retirada: 404, noDisponible: 503 };
/** @type {import('../../web/scripts/secciones-publicas.js').MemoriaAutoridad} */
const memoriaSecciones = { actual: null, porAutoridad: new Map(), soloMemoria: false };
async function disponibilidadSecciones() {
  return consultarAutoridadSecciones({
    url: URL_SECCIONES,
    memoria: memoriaSecciones,
    abrir: () => caches.open(COPIA_SECCIONES),
    solicitar: () =>
      fetch(URL_SECCIONES, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(PLAZO_SECCIONES_MS) }),
    bloquear: (accion) => navigator.locks.request(COPIA_SECCIONES, accion),
  });
}

/** @param {string} clave */
function seccionDeLaClave(clave) {
  return seccionDeLaRuta(`/${new URL(clave).pathname.slice(BASE.pathname.length)}`);
}
/**
 * @param {number} estado
 * @param {'sin-conexion' | 'no-comprobada' | 'retirada' | 'otra-version' | 'acceso-sin-conexion'} nombre
 */
function paginaDeEstado(estado, nombre) {
  return new Response(PAGINAS_DEL_SERVICIO[nombre].replaceAll('{{inicio}}', urlDe('inicio.html')), {
    status: estado,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': CSP_DE_LAS_PAGINAS,
    },
  });
}
const ACTIVAR_VERSION_NUEVA = 'ACTIVATE_UPDATE';
const PRIMER_FALLO_DEL_SERVIDOR = 500;

/**
 * @param {Request} peticion
 * @param {URL} url
 */
function seccionPublicaDePeticion(peticion, url) {
  if (peticion.method !== 'GET' || url.origin !== BASE.origin || !url.pathname.startsWith(BASE.pathname)) {
    return undefined;
  }
  const seccion = seccionDeLaClave(claveDeCopia(url, BASE));
  const exigeRed = rutaFueraDeLaCopia(url.pathname.slice(BASE.pathname.length));
  return seccion === 'recorrido' && exigeRed ? undefined : seccion;
}

export {
  ACTIVAR_VERSION_NUEVA,
  disponibilidadSecciones,
  HTTP_SECCIONES,
  PRIMER_FALLO_DEL_SERVIDOR,
  paginaDeEstado,
  seccionDeLaClave,
  seccionPublicaDePeticion,
};
