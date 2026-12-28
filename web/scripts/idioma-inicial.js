{
  const CLAVE_IDIOMA = 'faro-idioma';
  /** @type {readonly ('es' | 'ca')[]} */
  const IDIOMAS = ['es', 'ca'];
  const IDIOMA_DE_PARTIDA = 'es';
  const PARAMETRO_IDIOMA = 'idioma';
  const ETIQUETAS = { ca: /^ca(-|$)/i, es: /^es(-|$)/i };
  const ESPERA_MAXIMA_MS = 1500;
  const raiz = document.documentElement;
  const origenDelGuion = document.currentScript?.getAttribute('src');
  const baseWeb = origenDelGuion ? new URL('../', new URL(origenDelGuion, document.baseURI)) : null;

  /** @param {string | null | undefined} valor */
  const idiomaValido = (valor) => IDIOMAS.find((idioma) => idioma === valor) ?? null;

  const idiomaDelEnlace = () => {
    const pedido = idiomaValido(new URLSearchParams(location.search).get(PARAMETRO_IDIOMA));
    if (!pedido) {
      return null;
    }
    const direccion = new URL(location.href);
    const filtro = document.currentScript?.getAttribute('data-filtro-idioma');
    const tieneFiltro = ['q', 'nivel', 'modalidad', 'tema', 'orden'].some((clave) => direccion.searchParams.has(clave));
    if (filtro && !direccion.searchParams.has(filtro) && tieneFiltro) {
      direccion.searchParams.set(filtro, pedido);
    }
    direccion.searchParams.delete(PARAMETRO_IDIOMA);
    history.replaceState(history.state, '', direccion.href);
    try {
      localStorage.setItem(CLAVE_IDIOMA, pedido);
    } catch {}
    return pedido;
  };
  const idiomaElegido = () => {
    try {
      return idiomaValido(localStorage.getItem(CLAVE_IDIOMA));
    } catch {
      return null;
    }
  };
  const idiomaDelNavegador = () => {
    const primero = navigator.languages?.[0] ?? navigator.language ?? '';
    return IDIOMAS.find((idioma) => ETIQUETAS[idioma].test(primero)) ?? IDIOMA_DE_PARTIDA;
  };

  /**
   * @type {Record<'es' | 'ca', string>}
   */
  const MANIFIESTOS = { es: 'manifest.webmanifest', ca: 'manifest-ca.webmanifest' };
  /** @param {'es' | 'ca'} idioma */
  const apuntarManifiesto = (idioma) => {
    if (baseWeb) {
      document.querySelector('link[rel=manifest]')?.setAttribute('href', new URL(MANIFIESTOS[idioma], baseWeb).href);
    }
  };

  /**
   * @param {string} idioma
   */
  const precargarDiccionario = (idioma) => {
    if (!baseWeb) {
      return;
    }
    const mapa = document.querySelector('script[type="importmap"]');
    try {
      const integridad = JSON.parse(mapa?.textContent || '{}').integrity;
      if (!integridad || typeof integridad !== 'object' || Array.isArray(integridad)) {
        return;
      }
      const destino = new URL(`idiomas/${idioma}.js`, baseWeb).href;
      const candidatas = Object.entries(integridad).flatMap(([ruta, huella]) => {
        const url = new URL(ruta, document.baseURI).href;
        return url === destino && typeof huella === 'string' && huella ? [{ url, huella }] : [];
      });
      if (candidatas.length !== 1 || !candidatas[0]) {
        return;
      }
      const enlace = document.createElement('link');
      enlace.rel = 'modulepreload';
      enlace.href = candidatas[0].url;
      enlace.integrity = candidatas[0].huella;
      document.head.append(enlace);
    } catch {}
  };

  const idioma = idiomaDelEnlace() ?? idiomaElegido() ?? idiomaDelNavegador();
  raiz.dataset.idioma = idioma;
  apuntarManifiesto(idioma);
  precargarDiccionario(idioma);
  if (idioma !== IDIOMA_DE_PARTIDA) {
    raiz.dataset.traduciendo = '';
    setTimeout(() => {
      delete raiz.dataset.traduciendo;
    }, ESPERA_MAXIMA_MS);
  }
}
