const AVISO_OTRA_PESTANA = 'rc-abre-en-otra-pestana';
const MARCAS_DEL_RECORRIDO = Object.freeze(['data-paso', 'data-conversacion']);

/** @type {WeakSet<Element>} */
const enOtraPestana = new WeakSet();

/**
 * @param {Element} elemento
 * @param {string} atributo
 * @param {string} palabra
 * @param {boolean} poner
 */
function cambiarPalabra(elemento, atributo, palabra, poner) {
  const palabras = (elemento.getAttribute(atributo) ?? '').split(/\s+/).filter((otra) => otra && otra !== palabra);
  if (poner) {
    palabras.push(palabra);
  }
  if (palabras.length) {
    elemento.setAttribute(atributo, palabras.join(' '));
  } else {
    elemento.removeAttribute(atributo);
  }
}

/**
 * @param {HTMLAnchorElement} enlace
 * @returns {boolean}
 */
function llevaAOtraPagina(enlace) {
  if (enlace.origin !== location.origin || enlace.hasAttribute('download')) {
    return false;
  }
  const mismaPagina = enlace.pathname === location.pathname && enlace.search === location.search;
  return !mismaPagina || enlace.hash === '';
}

/** @param {HTMLAnchorElement} enlace @param {boolean} otraPestana */
function cambiarDestino(enlace, otraPestana) {
  if (otraPestana) {
    enlace.setAttribute('target', '_blank');
    enOtraPestana.add(enlace);
  } else {
    enlace.removeAttribute('target');
    enOtraPestana.delete(enlace);
  }
  cambiarPalabra(enlace, 'rel', 'noopener', otraPestana);
  cambiarPalabra(enlace, 'aria-describedby', AVISO_OTRA_PESTANA, otraPestana);
}

/**
 * @param {boolean} hayQuePerder
 */
function ponerAlDia(hayQuePerder) {
  for (const enlace of document.querySelectorAll('a[href]')) {
    if (!(enlace instanceof HTMLAnchorElement)) {
      continue;
    }
    const nuestro = enOtraPestana.has(enlace);
    if (nuestro === hayQuePerder) {
      continue;
    }
    if (nuestro || (!enlace.hasAttribute('target') && llevaAOtraPagina(enlace))) {
      cambiarDestino(enlace, hayQuePerder);
    }
  }
}

/**
 * @param {() => boolean} hayAlgoQuePerder
 * @returns {void}
 */
export function abrirFueraSinPerderLaConversacion(hayAlgoQuePerder) {
  const alCambiar = () => ponerAlDia(hayAlgoQuePerder());
  new MutationObserver(alCambiar).observe(document.body, {
    subtree: true,
    childList: true,
    attributeFilter: [...MARCAS_DEL_RECORRIDO],
  });
  document.addEventListener('input', alCambiar);
  document.addEventListener('focusin', alCambiar, true);
  document.addEventListener('click', alCambiar, true);
  alCambiar();
}
