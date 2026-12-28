import { limpiarDatosPersonales } from './privacidad.ts';

const TRAMO_ENTRE_CORCHETES = /\[[^\]]+\]/g;
const MARCAS_DE_LIMPIEZA: ReadonlySet<string> = new Set([
  '[nombre eliminado]',
  '[dirección eliminada]',
  '[teléfono eliminado]',
  '[tarjeta eliminada]',
  '[correo eliminado]',
  '[cuenta eliminada]',
  '[documento eliminado]',
  '[enlace eliminado]',
  '[usuario eliminado]',
  '[número de la Seguridad Social eliminado]',
  '[cifras eliminadas]',
  '[empresa]',
]);

export interface OpcionesTextoParaBuscar {
  omitirCorchetes?: boolean;
}

export function textoParaBuscar(texto: string, { omitirCorchetes = false }: OpcionesTextoParaBuscar = {}): string {
  return limpiarDatosPersonales(texto)
    .texto.replace(TRAMO_ENTRE_CORCHETES, (tramo) => (omitirCorchetes || MARCAS_DE_LIMPIEZA.has(tramo) ? ' ' : tramo))
    .replace(/\s+/g, ' ')
    .trim();
}
