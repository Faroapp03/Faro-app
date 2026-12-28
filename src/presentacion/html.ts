const ENTIDADES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export function escapar(texto: string): string {
  return texto.replace(/[&<>"]/g, (caracter) => ENTIDADES[caracter] ?? caracter);
}
