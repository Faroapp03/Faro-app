export const CAMINO_A_MANO_POR_DEFECTO = true;

export function descripcionDelCaminoAMano(encendido: boolean): string {
  return encendido ? 'selección manual disponible' : 'selección manual deshabilitada';
}
