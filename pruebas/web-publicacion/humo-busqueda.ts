const MIN_LETRAS = 5;

export function palabraDelTitulo(titulo: string): string {
  const palabras = titulo.match(/[\p{L}\p{N}]+/gu) ?? [];
  const palabra = palabras.find((p) => [...p].length >= MIN_LETRAS) ?? palabras[0];
  if (!palabra) {
    throw new Error('El título del primer curso no contiene texto buscable');
  }
  return palabra;
}
