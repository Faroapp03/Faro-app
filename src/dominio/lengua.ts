import { IDIOMA_POR_DEFECTO, type Idioma, type IdiomaDeDato } from '../comun/idioma.ts';
import {
  type CampoDeTarea,
  type DatoEnIdioma,
  textoDeTareaEn,
  tituloCnoEn,
  tituloEscoEn,
  tituloIscoEn,
} from './datos-en-idioma.ts';
import { TEXTOS_INFORME_ES, type TextosInforme } from './textos-informe.ts';
import { TEXTOS_INFORME_CA } from './textos-informe-ca.ts';
import type { TextoSinTraducir } from './tipos-informe.ts';
import type { Datos } from './tipos-paquete.ts';

export interface Lengua {
  readonly idioma: Idioma;
  readonly textos: TextosInforme;
  usar(dato: DatoEnIdioma): string;
  original(texto: string, idioma: IdiomaDeDato): string;
  tituloIsco(codigo: string): string;
  tituloCno(codigo: string): string;
  tituloEsco(esco: string): string;
  textoDeTarea(id: string, campo: CampoDeTarea): string | null;
  fraseDeIa(frase: DatoEnIdioma): DatoEnIdioma;
  sinTraducir(): TextoSinTraducir[];
  hayTraducciones(): boolean;
}

export function textosDelInforme(idioma: Idioma): TextosInforme {
  return idioma === 'ca' ? TEXTOS_INFORME_CA : TEXTOS_INFORME_ES;
}

export function crearLengua(
  datos: Datos,
  idioma: Idioma = IDIOMA_POR_DEFECTO,
  frasesTraducidas: ReadonlyMap<string, string> = new Map(),
): Lengua {
  const apuntados = new Map<string, IdiomaDeDato>();
  let traducciones = 0;
  const usar = ({ texto, idioma: delDato, oficial }: DatoEnIdioma): string => {
    if (delDato !== idioma) {
      apuntados.set(texto, delDato);
    } else if (idioma !== IDIOMA_POR_DEFECTO && !oficial) {
      traducciones += 1;
    }
    return texto;
  };
  return {
    idioma,
    textos: textosDelInforme(idioma),
    usar,
    original: (texto, delDato) => usar({ texto, idioma: delDato, oficial: true }),
    tituloIsco: (codigo) => {
      const titulo = tituloIscoEn(datos, codigo, idioma);
      return titulo ? usar(titulo) : codigo;
    },
    tituloCno: (codigo) => {
      const titulo = tituloCnoEn(datos, codigo, idioma);
      return titulo ? usar(titulo) : codigo;
    },
    tituloEsco: (esco) => usar(tituloEscoEn(datos, esco, idioma)),
    textoDeTarea: (id, campo) => {
      const texto = textoDeTareaEn(datos, id, campo, idioma);
      return texto ? usar(texto) : null;
    },
    fraseDeIa: (frase) => {
      const traducida = frase.idioma === idioma ? undefined : frasesTraducidas.get(frase.texto);
      return traducida === undefined ? frase : { texto: traducida, idioma };
    },
    sinTraducir: () => [...apuntados].map(([texto, delDato]) => ({ texto, idioma: delDato })),
    hayTraducciones: () => traducciones > 0,
  };
}
