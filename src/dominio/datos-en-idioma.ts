import { IDIOMA_DE_LOS_DATOS, type Idioma, type IdiomaDeDato } from '../comun/idioma.ts';
import type { Datos } from './tipos-paquete.ts';

export interface DatoEnIdioma {
  texto: string;
  idioma: IdiomaDeDato;
  oficial?: true;
}

export type CampoDeTarea = 'corto' | 'texto' | 'ia_podria' | 'lo_tuyo';

const CAMPO_EN_CASTELLANO = { corto: 'corto', texto: 'texto_es', ia_podria: 'ia_podria', lo_tuyo: 'lo_tuyo' } as const;

function traduccionOOriginal(traduccion: string | undefined, original: string, idioma: Idioma): DatoEnIdioma {
  if (idioma !== IDIOMA_DE_LOS_DATOS && traduccion) {
    return { texto: traduccion, idioma };
  }
  return { texto: original, idioma: IDIOMA_DE_LOS_DATOS };
}

function oficialEn(oficial: string | undefined, idioma: Idioma): DatoEnIdioma | null {
  return idioma !== IDIOMA_DE_LOS_DATOS && oficial ? { texto: oficial, idioma, oficial: true } : null;
}

export function tituloIscoEn(datos: Datos, codigo: string, idioma: Idioma): DatoEnIdioma | null {
  const original = datos.clasificaciones.isco08_es[codigo];
  if (original === undefined) {
    return null;
  }
  return oficialEn(datos.catalan?.grupos[codigo], idioma) ?? { texto: original, idioma: IDIOMA_DE_LOS_DATOS };
}

export function tituloCnoEn(datos: Datos, codigo: string, idioma: Idioma): DatoEnIdioma | null {
  const original = datos.clasificaciones.cno11[codigo]?.titulo;
  if (original === undefined) {
    return null;
  }
  return oficialEn(datos.catalan?.grupos_cno11?.[codigo], idioma) ?? { texto: original, idioma: IDIOMA_DE_LOS_DATOS };
}

export function tituloEscoEn(datos: Datos, esco: string, idioma: Idioma): DatoEnIdioma {
  return traduccionOOriginal(
    datos.catalan?.ocupaciones[esco],
    (datos.esco.ocupaciones[esco] as Datos['esco']['ocupaciones'][string]).titulo,
    idioma,
  );
}

export function textoDeTareaEn(datos: Datos, id: string, campo: CampoDeTarea, idioma: Idioma): DatoEnIdioma | null {
  const original = datos.textos.tareas[id]?.[CAMPO_EN_CASTELLANO[campo]];
  if (original === undefined) {
    return null;
  }
  return traduccionOOriginal(datos.catalan?.tareas[id]?.[campo], original, idioma);
}
