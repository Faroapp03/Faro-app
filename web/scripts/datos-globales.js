import './sitio.js';
import './compatibilidad.js';
import { CAPITULOS_DEL_TRABAJO, numeroDelCapitulo } from './datos-globales/capitulos.js';
import { leerResumenCursos } from './datos-globales/cursos.js';
import { diapositivasDelDossier } from './datos-globales/diapositivas.js';
import { cargarLaPagina } from './datos-globales/pagina.js';
import { abrirPaginaDe, paginarCapitulos, seguirFragmento } from './datos-globales/paginacion.js';
import { entradasDelIndice, saltosConFoco } from './datos-globales/seccion.js';
import { leerResumenTrabajo } from './datos-globales/trabajo.js';
import { crear, porId } from './dom.js';

/**
 * @import { DatosGlobales } from './datos-globales/datos.js'
 */

const preguntas = porId('datos-globales-preguntas');
const indice = porId('datos-globales-indice', HTMLOListElement);
const resumen = porId('datos-globales-resumen');
const capitulos = porId('datos-globales-capitulos');
const barra = porId('datos-globales-paginas');
const lista = porId('datos-globales-paginas-lista');
const estadoDePagina = porId('datos-globales-pagina-estado');
/** @type {import('./datos-globales/paginacion.js').Paginacion | null} */
let paginacion = null;
const abrir = (/** @type {HTMLElement} */ destino) => {
  if (paginacion) {
    abrirPaginaDe(paginacion, destino);
  }
};

/**
 * @param {HTMLElement[]} entradas
 */
function mitad(entradas) {
  return crear(
    'li',
    { className: 'dg-indice-mitad' },
    crear('ol', { className: 'dg-indice-mitad-lista' }, ...entradas),
  );
}

/** @param {DatosGlobales} datos */
function ensenar(datos) {
  const trabajo = leerResumenTrabajo();
  if (!trabajo) {
    throw new Error('Falta el resumen del trabajo en la página: la construcción no lo dejó');
  }
  const { secciones, ids } = diapositivasDelDossier(datos, trabajo, leerResumenCursos());
  const entradas = entradasDelIndice(secciones);
  const delTrabajo = (/** @type {number} */ i) => CAPITULOS_DEL_TRABAJO.includes(ids[i] ?? '');
  resumen.hidden = true;
  capitulos.replaceChildren(...secciones);
  indice.classList.add('dg-indice--dossier');
  indice.replaceChildren(
    mitad(entradas.filter((_, i) => delTrabajo(i))),
    mitad(entradas.filter((_, i) => !delTrabajo(i))),
  );
  paginacion = paginarCapitulos({
    capitulos: secciones,
    barra,
    lista,
    estado: estadoDePagina,
    numeros: ids.map(numeroDelCapitulo),
  });
  preguntas.hidden = false;
  capitulos.hidden = false;
}

seguirFragmento(() => paginacion, resumen);
saltosConFoco(resumen, abrir);
saltosConFoco(preguntas, abrir);
saltosConFoco(capitulos, abrir);
void cargarLaPagina(ensenar);
