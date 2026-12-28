import { texto } from '../scripts/textos.js';

/** @typedef {{nombre:string, enlace:string}} Apartado */

/** @param {string} valor */
const normalizarEspacios = (valor) => valor.replace(/\s+/gu, ' ').trim();
/** @param {string} valor */
const normal = (valor) => normalizarEspacios(valor.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());

/** @param {Element} nav @returns {Apartado[]} */
export function apartadosDe(nav) {
  return Array.from(nav.querySelectorAll('a[data-ir]')).map((enlace) => ({
    nombre: normalizarEspacios(enlace.textContent ?? ''),
    enlace: enlace.getAttribute('href') ?? '',
  }));
}

/**
 * @param {readonly Apartado[]} apartados
 * @param {string} consulta
 * @returns {Apartado|null}
 */
export function buscarApartado(apartados, consulta) {
  const buscado = normal(consulta);
  if (!buscado) {
    return null;
  }
  const nombres = apartados.map((a) => normal(a.nombre));
  const criterios = [
    (/** @type {string} */ n) => n === buscado,
    (/** @type {string} */ n) => n.startsWith(buscado),
    (/** @type {string} */ n) => n.includes(buscado),
  ];
  for (const cumple of criterios) {
    const indice = nombres.findIndex(cumple);
    if (indice >= 0) {
      return apartados[indice] ?? null;
    }
  }
  return null;
}

/** @param {Document} doc @param {Window} ventana */
export function iniciarBuscador(doc, ventana) {
  const campo = /** @type {HTMLInputElement|null} */ (doc.querySelector('#panel-buscar'));
  const sugerencias = doc.querySelector('#panel-buscar-apartados');
  const nav = doc.querySelector('#navegacion-panel');
  const armazon = /** @type {HTMLElement|null} */ (doc.querySelector('[data-armazon]'));
  if (!campo || !sugerencias || !nav || !armazon) {
    return null;
  }
  function sugerir() {
    sugerencias?.replaceChildren(
      ...apartadosDe(/** @type {Element} */ (nav)).map(({ nombre }) => {
        const opcion = doc.createElement('option');
        opcion.value = nombre;
        return opcion;
      }),
    );
  }
  function ir() {
    const campoActual = /** @type {HTMLInputElement} */ (campo);
    const apartado = buscarApartado(apartadosDe(/** @type {Element} */ (nav)), campoActual.value);
    if (!apartado) {
      campoActual.setCustomValidity(texto('panel.buscar.sin-resultado'));
      campoActual.reportValidity();
      return;
    }
    campoActual.value = '';
    ventana.location.hash = apartado.enlace;
  }
  campo.addEventListener('focus', sugerir);
  campo.addEventListener('input', (evento) => {
    campo.setCustomValidity('');
    if (/** @type {InputEvent} */ (evento).inputType === 'insertReplacementText') {
      ir();
    }
  });
  campo.addEventListener('keydown', (evento) => {
    const tecla = /** @type {KeyboardEvent} */ (evento).key;
    if (tecla === 'Enter') {
      evento.preventDefault();
      ir();
    } else if (tecla === 'Escape') {
      campo.value = '';
      campo.setCustomValidity('');
    }
  });
  doc.addEventListener('keydown', (evento) => {
    const pulsacion = /** @type {KeyboardEvent} */ (evento);
    if ((pulsacion.metaKey || pulsacion.ctrlKey) && pulsacion.key.toLowerCase() === 'k' && !armazon.hidden) {
      pulsacion.preventDefault();
      campo.focus();
    }
  });
  return { ir, sugerir };
}
