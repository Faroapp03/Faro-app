const VOCABULARIO_IPTC = 'http://cv.iptc.org/newscodes/digitalsourcetype/';
export const ESCRITO_CON_IA = `${VOCABULARIO_IPTC}trainedAlgorithmicMedia`;
export const MEZCLA_CON_IA = `${VOCABULARIO_IPTC}compositeSynthetic`;
const VERSION_MARCA = 1;

export type AccionDeLaIa = 'redactado' | 'estimado' | 'traducido' | 'propuesto' | 'elegido';

export interface FragmentoConIa {
  campo: string;
  accion: AccionDeLaIa;
  modo: 'paquete' | null;
  modelo: null;
  fuenteDigital: typeof ESCRITO_CON_IA;
}

export type OrigenSinIa = 'datos-oficiales' | 'reglas-de-faro' | 'persona';

interface CampoSinIa {
  campo: string;
  origen: OrigenSinIa;
}

export interface MarcaIa {
  version: typeof VERSION_MARCA;
  fuenteDigital: typeof MEZCLA_CON_IA | null;
  modo: 'sin-ia';
  modelo: null;
  conIa: FragmentoConIa[];
  sinIa: CampoSinIa[];
}

export function conIaDe(campo: string, accion: AccionDeLaIa): FragmentoConIa {
  return {
    campo,
    accion,
    modo: null,
    modelo: null,
    fuenteDigital: ESCRITO_CON_IA,
  };
}

export function conIaDelPaquete(campo: string, accion: AccionDeLaIa): FragmentoConIa {
  return {
    campo,
    accion,
    modo: 'paquete',
    modelo: null,
    fuenteDigital: ESCRITO_CON_IA,
  };
}

export function marcaIa(conIa: FragmentoConIa[], sinIa: Record<string, OrigenSinIa>): MarcaIa {
  return {
    version: VERSION_MARCA,
    fuenteDigital: conIa.length > 0 ? MEZCLA_CON_IA : null,
    modo: 'sin-ia',
    modelo: null,
    conIa,
    sinIa: Object.entries(sinIa).map(([campo, origen]) => ({ campo, origen })),
  };
}
