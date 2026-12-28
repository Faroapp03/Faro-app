{
  const CLAVE_TEMA = 'faro-tema';
  const TEMAS = ['claro', 'oscuro'];
  const TEMA_PREDETERMINADO = 'claro';
  const COLORES_DE_LA_BARRA = { claro: '#f4f3f0', oscuro: '#111317' };

  /** @returns {keyof typeof COLORES_DE_LA_BARRA | null} */
  const temaElegido = () => {
    try {
      const guardado = localStorage.getItem(CLAVE_TEMA);
      return guardado !== null && TEMAS.includes(guardado)
        ? /** @type {keyof typeof COLORES_DE_LA_BARRA} */ (guardado)
        : null;
    } catch {
      return null;
    }
  };

  const tema = temaElegido() ?? TEMA_PREDETERMINADO;
  document.documentElement.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLORES_DE_LA_BARRA[tema]);
}
