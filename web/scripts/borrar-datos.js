import './sitio.js';
import { avisarBorrado } from './aviso-de-borrado.js';
import { borrarSecretoDeFirma } from './motor-local/secreto-firma.js';
import { COPIA_SECCIONES } from './secciones.js';
import { texto } from './textos.js';

const PREFIJO = 'faro-';
const BASE = new URL('../', import.meta.url);
const PREFIJO_COPIAS = `faro:${BASE.href}:`;
const PREFIJO_PAQUETE = 'faro-paquete-';
const COPIA_DEL_ESTADO = `faro-estado:${BASE.href}`;
const INICIO = 'inicio.html';
/**
 * @param {Storage} almacen
 * @returns {void}
 */
function borrarClaves(almacen) {
  const deFaro = Object.keys(almacen).filter((clave) => clave.startsWith(PREFIJO));
  for (const clave of deFaro) {
    almacen.removeItem(clave);
  }
}

/**
 * @returns {void}
 */
function borrarAlmacenamiento() {
  try {
    borrarClaves(localStorage);
  } catch (error) {
    console.warn('Faro no ha podido borrar sus claves de localStorage.', error);
  }
  try {
    borrarClaves(sessionStorage);
  } catch (error) {
    console.warn('Faro no ha podido borrar sus claves de sessionStorage.', error);
  }
}

/**
 * @param {Promise<unknown>[]} operaciones
 * @returns {Promise<void>}
 */
async function esperarBorrados(operaciones) {
  const resultados = await Promise.allSettled(operaciones);
  for (const resultado of resultados) {
    if (resultado.status === 'rejected') {
      throw resultado.reason;
    }
  }
}

/**
 * @returns {Promise<void>}
 */
async function borrarCopiaSinConexion() {
  if ('caches' in window) {
    const nombres = await caches.keys();
    const deFaro = nombres.filter(
      (nombre) =>
        nombre === COPIA_DEL_ESTADO ||
        (nombre !== COPIA_SECCIONES && (nombre.startsWith(PREFIJO_COPIAS) || nombre.startsWith(PREFIJO_PAQUETE))),
    );
    await esperarBorrados(deFaro.map((nombre) => caches.delete(nombre)));
  }
  const registro = await navigator.serviceWorker?.getRegistration(BASE.href);
  if (registro?.scope === BASE.href) {
    await registro.unregister();
  }
}

/**
 * @param {PromiseSettledResult<unknown>} resultado
 * @param {string} aviso
 * @returns {void}
 */
function avisarSiFallo(resultado, aviso) {
  if (resultado.status === 'rejected') {
    console.warn(aviso, resultado.reason);
  }
}

/**
 * @returns {Promise<boolean>}
 */
export async function borrarLoDeFaro() {
  borrarAlmacenamiento();
  const [copia, secreto] = await Promise.allSettled([borrarCopiaSinConexion(), borrarSecretoDeFirma()]);
  avisarSiFallo(copia, 'Faro no ha podido borrar su copia sin conexión.');
  avisarSiFallo(secreto, 'Faro no ha podido borrar el secreto de firma del motor del dispositivo.');
  avisarBorrado();
  return secreto.status !== 'rejected';
}

async function borrarTodo() {
  if (!confirm(texto('informacion-y-creditos.borrar.confirmar'))) {
    return;
  }
  if (!(await borrarLoDeFaro())) {
    alert(texto('informacion-y-creditos.borrar.error'));
    return;
  }
  location.href = INICIO;
}

document.getElementById('borrar-todo')?.addEventListener('click', borrarTodo);
