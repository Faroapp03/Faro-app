const MARCAS_DIACRITICAS = /[̀-ͯ]/g;
const SIGNOS_Y_ESPACIOS = /[^a-z0-9]+/g;

export function sinAcentos(texto: string): string {
  return texto.toLowerCase().normalize('NFD').replace(MARCAS_DIACRITICAS, '');
}

export function normalizar(texto: string): string {
  return sinAcentos(texto).replace(SIGNOS_Y_ESPACIOS, ' ').trim();
}

export function listaDeComas(texto: string | undefined): string[] {
  return (texto ?? '')
    .split(',')
    .map((elemento) => elemento.trim())
    .filter(Boolean);
}
