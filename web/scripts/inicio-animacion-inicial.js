(() => {
  const PLAZO_MARCA_MS = 2000;
  let desdeMenu = false;
  const navegacion = /** @type {PerformanceNavigationTiming | undefined} */ (
    performance.getEntriesByType?.('navigation')?.[0]
  );
  try {
    const marca = JSON.parse(sessionStorage.getItem('faro-inicio-desde-menu') || 'null');
    sessionStorage.removeItem('faro-inicio-desde-menu');
    const destino = new URL(location.href);
    destino.hash = '';
    const origen = new URL(marca?.origen);
    const referente = document.referrer ? new URL(document.referrer) : null;
    if (referente) {
      referente.hash = '';
    }
    origen.hash = '';
    const distancia = Math.abs(performance.timeOrigin - marca?.instante);
    desdeMenu =
      navegacion?.type === 'navigate' &&
      distancia <= PLAZO_MARCA_MS &&
      marca?.destino === destino.href &&
      marca?.origen === origen.href &&
      origen.origin === destino.origin &&
      origen.href !== destino.href &&
      (!referente || referente.href === origen.href);
  } catch {}
  if (
    !desdeMenu &&
    navegacion?.type !== 'back_forward' &&
    typeof matchMedia === 'function' &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    document.documentElement.classList.add('inicio-permitido');
  }
})();
