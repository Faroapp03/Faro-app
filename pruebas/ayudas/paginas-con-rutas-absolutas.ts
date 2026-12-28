export const PAGINAS_CON_RUTAS_ABSOLUTAS: ReadonlySet<string> = new Set(['no-existe.html']);

export function conRutasRelativas(pagina: string, html: string): string {
  return PAGINAS_CON_RUTAS_ABSOLUTAS.has(pagina) ? html.replaceAll(/\b(href|src)="\/(?!\/)/g, '$1="') : html;
}
