/**
 * @param {HTMLElement} raiz
 * @param {AbortSignal} signal
 */
export function prepararImpresion(raiz, signal) {
  if (signal.aborted) {
    return;
  }
  /** @type {{titulo: string, idioma: string} | null} */
  let anterior = null;
  const abrir = () => {
    if (anterior !== null || document.documentElement.classList.contains('imprimir-hoja')) {
      return;
    }
    anterior = { titulo: document.title, idioma: document.documentElement.lang };
    const informe = raiz.matches('[data-titulo-pdf]') ? raiz : raiz.querySelector('[data-titulo-pdf]');
    document.title = informe?.getAttribute('data-titulo-pdf') || anterior.titulo;
    document.documentElement.lang = informe?.getAttribute('lang') || anterior.idioma;
  };
  const restaurar = () => {
    if (anterior === null) {
      return;
    }
    document.title = anterior.titulo;
    document.documentElement.lang = anterior.idioma;
    anterior = null;
  };
  window.addEventListener('beforeprint', abrir, { signal });
  window.addEventListener('afterprint', restaurar, { signal });
  signal.addEventListener('abort', restaurar, { once: true });
}
