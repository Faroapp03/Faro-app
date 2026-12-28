import './sitio.js';
import { crear, porId } from './dom.js';
import { alCambiarIdioma } from './idioma.js';
import { texto } from './textos.js';
import { comprobarLoServido, entornoDelNavegador } from './verificable/comprobacion.js';

/** @import { ArchivoComprobado, EstadoDelArchivo, Resultado } from './verificable/comprobacion.js' */

const SEMAFORO = Object.freeze({
  coincide: 'doctor-bien',
  'no-coincide': 'doctor-fallo',
  'no-disponible': 'doctor-atencion',
});

const estado = porId('verificable-estado');
const resultadoSeccion = porId('verificable-resultado');
const nodoFirma = porId('verificable-firma');
const nodoPaquete = porId('verificable-paquete');
const cuantos = porId('verificable-cuantos');
const significado = porId('verificable-significado');
const lista = porId('verificable-lista', HTMLUListElement);
const repetir = porId('verificable-repetir', HTMLButtonElement);

/**
 * @type {Resultado | null}
 */
let ultima = null;

/**
 * @param {ArchivoComprobado} archivo
 * @returns {HTMLLIElement}
 */
function fila(archivo) {
  return crear(
    'li',
    { className: `doctor-fila ${SEMAFORO[archivo.estado]}` },
    crear('span', { className: 'doctor-marca' }),
    crear('p', { className: 'doctor-semaforo', textContent: texto(`verificable.archivo.${archivo.estado}`) }),
    crear('p', {}, crear('code', { textContent: archivo.ruta })),
  );
}

/**
 * @returns {void}
 */
function pintar() {
  if (!ultima) {
    return;
  }
  const { veredicto, motivo, paquete, firma, archivos } = ultima;
  const contar = (/** @type {EstadoDelArchivo} */ buscado) =>
    archivos.filter((archivo) => archivo.estado === buscado).length;
  const valores = {
    total: archivos.length,
    coinciden: contar('coincide'),
    fallan: contar('no-coincide'),
    faltan: contar('no-disponible'),
  };
  estado.textContent = texto(`verificable.veredicto.${veredicto}`, valores);
  nodoFirma.textContent = texto(`verificable.firma.${firma}`, { motivo: motivo ?? '' });
  nodoPaquete.textContent = paquete ?? texto('verificable.paquete.desconocido');
  cuantos.textContent = texto('verificable.cuantos.valor', valores);
  significado.textContent = texto(`verificable.significado.${veredicto}`);
  lista.replaceChildren(...archivos.map(fila));
  resultadoSeccion.hidden = false;
}

/**
 * @param {{ enfocar: boolean }} opciones
 * @returns {Promise<void>}
 */
async function comprobar({ enfocar }) {
  repetir.disabled = true;
  estado.textContent = texto('verificable.estado.comprobando');
  try {
    ultima = await comprobarLoServido(entornoDelNavegador());
    pintar();
    if (enfocar) {
      resultadoSeccion.focus();
    }
  } finally {
    repetir.disabled = false;
  }
}

repetir.addEventListener('click', () => {
  void comprobar({ enfocar: true });
});
alCambiarIdioma(pintar);
void comprobar({ enfocar: false });
