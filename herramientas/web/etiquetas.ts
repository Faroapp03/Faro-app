export interface Etiqueta {
  nombre: string;
  cierre: boolean;
  atributos: Map<string, string | null>;
  texto: string;
}

const PATRON_ETIQUETA = /<(\/?)([a-z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/gi;
const PATRON_ATRIBUTO = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

export function sinComentariosHtml(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

function leerAtributos(texto: string): Map<string, string | null> {
  const atributos = new Map<string, string | null>();
  for (const [, nombre = '', doble, simple, sinComillas] of texto.matchAll(PATRON_ATRIBUTO)) {
    const clave = nombre.toLowerCase();
    if (!atributos.has(clave)) {
      atributos.set(clave, doble ?? simple ?? sinComillas ?? null);
    }
  }
  return atributos;
}

export function etiquetasDe(html: string): Etiqueta[] {
  return [...html.matchAll(PATRON_ETIQUETA)].map(([texto, barra, nombre = '', atributos = '']) => ({
    nombre: nombre.toLowerCase(),
    cierre: barra === '/',
    atributos: leerAtributos(atributos),
    texto,
  }));
}

export function aperturas(etiquetas: readonly Etiqueta[], nombre?: string): Etiqueta[] {
  return etiquetas.filter((etiqueta) => !etiqueta.cierre && (!nombre || etiqueta.nombre === nombre));
}
