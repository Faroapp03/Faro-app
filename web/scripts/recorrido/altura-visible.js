const SIN_AMPLIAR = 1;
const PAGINA_QUE_SE_DESPLAZA = '(max-height: 320px)';

/** @param {VisualViewport} vista */
function anotarAltura(vista) {
  const raiz = document.documentElement.style;
  if (vista.scale > SIN_AMPLIAR) {
    raiz.removeProperty('--alto-visible');
    return;
  }
  raiz.setProperty('--alto-visible', `${Math.round(vista.height)}px`);
}

export function seguirAlturaVisible() {
  const vista = window.visualViewport;
  if (!vista) {
    return;
  }
  vista.addEventListener('resize', () => anotarAltura(vista));
  anotarAltura(vista);
}

export function llevarLaOpcionEnfocadaALaVista() {
  const conPocoAlto = matchMedia(PAGINA_QUE_SE_DESPLAZA);
  document.addEventListener('focusin', ({ target }) => {
    const opcion = target instanceof Element ? target.closest('.rc-opcion') : null;
    if (opcion && conPocoAlto.matches) {
      opcion.scrollIntoView({ block: 'nearest' });
    }
  });
}
