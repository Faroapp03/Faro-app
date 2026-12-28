import './acreditaciones/pasos-textos.js';
import { buscar } from './acreditaciones/buscar.js';
import { alias, datos } from './acreditaciones/catalogo.js';
import { pintarFicha } from './acreditaciones/fichas.js';
import { cerrarPaneles, filtradas, pintarFiltros } from './acreditaciones/filtros.js';
import { crearIndice } from './acreditaciones/indice.js';
import { POR_PAGINA, pintarPaginas } from './acreditaciones/paginacion.js';
import { iniciarGuia } from './acreditaciones/pasos-guia.js';
import {
  cifra,
  crear,
  estado,
  idiomaLocal,
  n,
  nombreOcupacion,
  obtener,
  palabrasDe,
  pintarTextos,
  t,
  todos,
} from './acreditaciones/presentacion.js';
import { familias } from './acreditaciones/textos.js';
import { porId } from './dom.js';

/** @import { Nombres } from './acreditaciones/textos.js' */
const MAX_SUGERENCIAS = 4,
  ESPERA_MS = 340,
  PLAZO_MS = 8000;
/** @type {Nombres[]} */
const EJEMPLOS = [
  ['Electricista', 'Electricista'],
  ['Panadera', 'Fornera'],
  ['Administrativo', 'Administratiu'],
];
const consulta = porId('acred-consulta', HTMLInputElement);
const indice = crearIndice(datos, alias, familias);
let resultado = indice.consultar('');
/** @type {string|null} */
let elegida = null;
/** @type {string[]} */
let sugeridas = [];
let pendiente = 0,
  secuencia = 0;
/** @type {AbortController|undefined} */
let controlador;
/** @param {string} texto @param {()=>void} fn @param {string} [clase] */
const botonAccion = (texto, fn, clase = '') => {
  const b = crear('button', { type: 'button', class: clase, texto });
  b.addEventListener('click', fn);
  return b;
};
function verLista() {
  consulta.blur();
  const h = obtener('[data-recuento]');
  h.focus({ preventScroll: true });
  h.scrollIntoView({ block: 'start' });
}
/** @param {string} id */
function escoger(id) {
  cancelar();
  elegida = elegida === id ? null : id;
  estado.pagina = 1;
  estado.orden = 'parecido';
  for (const b of todos('[data-oficios] .oficio')) {
    b.setAttribute('aria-pressed', String(b.dataset.oficio === elegida));
  }
  pintar();
}
function ajustarVacio() {
  obtener('.nota-oferta').textContent = (resultado.orientativo && !elegida ? `${t('cercanas')} ` : '') + t('oferta');
  obtener('[data-orden]').hidden = obtener('[data-lista]').childElementCount === 0;
  obtener('.seguir-faro').hidden = !obtener('[data-lista]').childElementCount;
  const ofreciendo = !elegida && sugeridas.length > 0 && obtener('[data-lista]').childElementCount === 0;
  for (const c of ['.cursos-resultados', '[data-vacio]', '[data-lista]']) {
    obtener(c).classList.toggle('esperando-oficio', ofreciendo && !estado.nivel && !estado.familia);
  }
  if (ofreciendo && !estado.nivel && !estado.familia) {
    obtener('[data-estado]').textContent = t('oficios');
    obtener('.seguir-faro').hidden = false;
  }
}
/** @param {HTMLElement} fila */
function ejemplosDeBusqueda(fila) {
  for (const par of EJEMPLOS) {
    fila.append(
      botonAccion(
        par[n()],
        () => {
          consulta.value = par[n()];
          cambio(true);
          mostrarOpciones();
        },
        'cursos-boton',
      ),
    );
  }
}
/** @param {HTMLElement} fila */
function opcionesDeBusqueda(fila) {
  for (const id of sugeridas.slice(0, MAX_SUGERENCIAS)) {
    const nombre = nombreOcupacion(id),
      b = botonAccion(nombre.charAt(0).toUpperCase() + nombre.slice(1), () => escoger(id), 'cursos-boton oficio');
    b.dataset.oficio = id;
    b.setAttribute('aria-pressed', String(id === elegida));
    fila.append(b);
  }
}
function pintarSugerencias() {
  const bloque = obtener('[data-oficios]'),
    ayuda = obtener('[data-anuncio]'),
    ejemplos = !estado.consulta.trim();
  bloque.replaceChildren();
  ayuda.textContent = '';
  if (!ejemplos && !sugeridas.length) {
    return;
  }
  const fila = crear('div', { class: 'oficios-fila', role: 'group', 'aria-labelledby': 'oficios-titulo' });
  if (ejemplos) {
    ejemplosDeBusqueda(fila);
  } else {
    opcionesDeBusqueda(fila);
  }
  bloque.append(
    crear('p', { class: 'oficios-titulo', id: 'oficios-titulo', texto: t(ejemplos ? 'ejemplos' : 'oficios') }),
    fila,
  );
  if (!ejemplos) {
    ajustarVacio();
    ayuda.textContent = `${t('oficios')} · ${Math.min(sugeridas.length, MAX_SUGERENCIAS)}`;
  }
}
function mostrarOpciones() {
  if (!sugeridas.length || obtener('[data-lista]').childElementCount === 1) {
    verLista();
    return;
  }
  consulta.blur();
  const b = obtener('.oficio');
  b.focus({ preventScroll: true });
  obtener('[data-oficios]').scrollIntoView({ block: 'nearest' });
}
function cancelar() {
  secuencia++;
  clearTimeout(pendiente);
  controlador?.abort();
}
/** @param {number} id @param {string} q */
async function sugerir(id, q) {
  const formulario = obtener('[data-filtros]');
  const idioma = estado.idioma;
  controlador = new AbortController();
  const { signal } = controlador;
  try {
    const motor = await buscar(q, idioma, { signal, timeoutMs: PLAZO_MS });
    if (id !== secuencia || elegida || idioma !== estado.idioma) {
      return;
    }
    const nuevas = indice.completar(q, sugeridas, motor);
    if (nuevas.join() !== sugeridas.join() && !obtener('[data-oficios]').contains(document.activeElement)) {
      sugeridas = nuevas;
      pintarSugerencias();
    }
    formulario.dataset.motor = 'listo';
  } catch {
    if (id === secuencia) {
      formulario.dataset.motor = 'sin-conexion';
    }
  }
}
function cambio(ahora = false) {
  cancelar();
  elegida = null;
  const q = consulta.value;
  estado.consulta = q;
  estado.pagina = 1;
  estado.orden = q ? 'parecido' : 'nombre';
  resultado = indice.consultar(q);
  sugeridas = resultado.opciones;
  if (sugeridas.length === 1 && resultado.puntos.filter((x) => x > 0).length === 1) {
    sugeridas = [];
  }
  pintarSugerencias();
  pintar();
  if (resultado.ampliar) {
    const id = secuencia;
    pendiente = window.setTimeout(
      () => {
        void sugerir(id, q);
      },
      ahora ? 0 : ESPERA_MS,
    );
  }
}

function pintar() {
  const puntos = elegida ? indice.paraOficio(elegida) : resultado.puntos;
  const orden = pintarFiltros(puntos, pintar);
  const palabras = palabrasDe(estado.consulta);
  const lista = filtradas(puntos).sort((a, b) => {
    const diferencia = orden === 'nivel' ? a.ficha.nivel - b.ficha.nivel : 0;
    const parecido = orden === 'parecido' ? b.puntos - a.puntos : 0;
    return diferencia || parecido || a.ficha.nombre[n()].localeCompare(b.ficha.nombre[n()], estado.idioma);
  });
  const inicio = (estado.pagina - 1) * POR_PAGINA;
  const recuento = lista.length === 1 ? t('recuento.1') : t('recuento', { n: cifra(lista.length) });
  obtener('[data-recuento]').textContent = recuento;
  obtener('[data-estado]').textContent = recuento;
  obtener('[data-lista]').replaceChildren(
    ...lista.slice(inicio, inicio + POR_PAGINA).map(({ ficha }) => pintarFicha(ficha, palabras, elegida)),
  );
  obtener('[data-vacio]').hidden = lista.length > 0;
  obtener('.cursos-resultados [data-quitar]').hidden = !(estado.consulta || estado.familia || estado.nivel);
  obtener('.nota-oferta').hidden = !lista.length;
  obtener('[data-limpiar]').hidden = !estado.consulta;
  pintarPaginas(lista.length, pintar);
  ajustarVacio();
}

const vacio = obtener('[data-vacio]');
vacio.append(obtener('[data-recorrido]', vacio));
obtener('[data-quitar]', vacio).hidden = true;
consulta.addEventListener('input', () => cambio());
obtener('[data-filtros]').addEventListener('submit', (e) => {
  e.preventDefault();
  mostrarOpciones();
});
obtener('[data-limpiar]').addEventListener('click', () => {
  consulta.value = '';
  cambio();
  consulta.focus();
});
for (const b of todos('[data-quitar]')) {
  b.addEventListener('click', () => {
    estado.familia = '';
    estado.nivel = '';
    consulta.value = '';
    cambio();
    consulta.focus();
  });
}
document.addEventListener('click', (event) => {
  if (event.target instanceof Element && !event.target.closest('.lecturas-desplegable')) {
    cerrarPaneles();
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    cerrarPaneles(true);
  }
});

window.addEventListener('pagehide', cancelar);
new MutationObserver(() => {
  if (estado.idioma === idiomaLocal()) {
    return;
  }
  estado.idioma = idiomaLocal();
  pintarTextos();
  pintarSugerencias();
  pintar();
}).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
pintarTextos();
pintarSugerencias();
pintar();
iniciarGuia();
