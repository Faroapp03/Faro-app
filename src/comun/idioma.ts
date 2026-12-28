import { IDIOMAS, type Idioma } from '../../compartido/contratos/idioma.ts';

export { IDIOMAS, type Idioma };

export type IdiomaDeDato = Idioma | 'en';

export const IDIOMA_POR_DEFECTO = 'es' satisfies Idioma;

export const IDIOMA_DE_LOS_DATOS = 'es' satisfies Idioma;

export function esIdioma(valor: unknown): valor is Idioma {
  return IDIOMAS.some((idioma) => idioma === valor);
}
