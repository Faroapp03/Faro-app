export interface FichasDeBarcelonaActiva {
  url_ficha: string;
  ocupaciones: Record<string, string>;
}

export function fichaDeBarcelonaActiva(datos: FichasDeBarcelonaActiva | undefined, esco: string | null): string | null {
  if (!datos || esco === null || !Object.hasOwn(datos.ocupaciones, esco)) {
    return null;
  }
  const ficha = datos.ocupaciones[esco];
  return ficha ? `${datos.url_ficha}${ficha}` : null;
}
