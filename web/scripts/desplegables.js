const FRAGMENTO_VALIDO = /^[\w-]+$/;

/** @returns {string} */
function fragmentoActual() {
  const fragmento = (globalThis.location?.hash ?? '').replace(/^#/, '');
  return FRAGMENTO_VALIDO.test(fragmento) ? fragmento : '';
}

/**
 * @param {readonly HTMLElement[]} desplegables
 * @param {string} fragmento
 * @returns {HTMLElement[]}
 */
export function abrirLosQueContienen(desplegables, fragmento) {
  if (!FRAGMENTO_VALIDO.test(fragmento)) {
    return [];
  }
  const abiertos = [];
  for (const desplegable of desplegables) {
    const seccion = desplegable.closest('section');
    const contiene =
      desplegable.id === fragmento || seccion?.id === fragmento || desplegable.querySelector(`#${fragmento}`);
    if (contiene && !desplegable.hasAttribute('open')) {
      desplegable.setAttribute('open', '');
      abiertos.push(desplegable);
    }
  }
  return abiertos;
}

/**
 * @param {HTMLElement[]} desplegables
 * @returns {void}
 */
export function abrirDesplegablesDelFragmento(desplegables) {
  const abrir = () => {
    abrirLosQueContienen(desplegables, fragmentoActual());
  };
  abrir();
  globalThis.addEventListener?.('hashchange', abrir);
}

/**
 * @param {string} fragmento
 * @returns {void}
 */
export function llevarAlDestino(fragmento) {
  const destino = document.getElementById(fragmento);
  if (!destino) {
    return;
  }
  destino.scrollIntoView({ block: 'start', behavior: 'instant' });
  if (!destino.hasAttribute('tabindex') && destino.tabIndex < 0) {
    destino.setAttribute('tabindex', '-1');
  }
  destino.focus({ preventScroll: true });
}

/**
 * @param {readonly HTMLElement[]} desplegables
 * @returns {void}
 */
export function abrirDesplegablesAlSeguirEnlaces(desplegables) {
  const seguir = () => {
    const fragmento = fragmentoActual();
    if (abrirLosQueContienen(desplegables, fragmento).length > 0) {
      llevarAlDestino(fragmento);
    }
  };
  seguir();
  globalThis.addEventListener?.('hashchange', seguir);
  document.addEventListener('click', (evento) => {
    const cita = evento.target instanceof Element ? evento.target.closest('a[href^="#ref-"]') : null;
    if (cita) {
      abrirLosQueContienen(desplegables, (cita.getAttribute('href') ?? '').slice(1));
    }
  });
}

/**
 * @param {readonly HTMLElement[]} desplegables
 * @returns {void}
 */
export function abrirDesplegablesAlImprimir(desplegables) {
  /** @type {HTMLElement[]} */
  let abiertosPorLaImpresion = [];
  globalThis.addEventListener?.('beforeprint', () => {
    abiertosPorLaImpresion = desplegables.filter((desplegable) => !desplegable.hasAttribute('open'));
    for (const desplegable of abiertosPorLaImpresion) {
      desplegable.setAttribute('open', '');
    }
  });
  globalThis.addEventListener?.('afterprint', () => {
    for (const desplegable of abiertosPorLaImpresion) {
      desplegable.removeAttribute('open');
    }
    abiertosPorLaImpresion = [];
  });
}
