export const MODOS_FORMACION_ABIERTA = Object.freeze(['no', 'publica', 'gratis'] as const);

export type ModoFormacionAbierta = (typeof MODOS_FORMACION_ABIERTA)[number];

const DESCRIPCION_DEL_MODO: Readonly<Record<ModoFormacionAbierta, string>> = Object.freeze({
  no: 'apagada',
  publica: 'solo pública',
  gratis: 'pública y gratuita de otras entidades',
});

export interface OfertaDeFormacion {
  readonly formacionAbierta: ModoFormacionAbierta;
  readonly citilabDePago: boolean;
}

export const OFERTA_POR_DEFECTO: OfertaDeFormacion = Object.freeze({
  formacionAbierta: 'publica',
  citilabDePago: false,
});

export function descripcionDeLaOferta({ formacionAbierta, citilabDePago }: OfertaDeFormacion): string {
  const deCitilab = citilabDePago ? 'con' : 'sin';
  return `formación abierta ${DESCRIPCION_DEL_MODO[formacionAbierta]} · Citilab ${deCitilab} cursos de pago`;
}
