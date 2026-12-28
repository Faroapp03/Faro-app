import type { Candidata } from '../../motores/ocupaciones/src/index.ts';
import { IDIOMA_POR_DEFECTO, type Idioma } from '../comun/idioma.ts';
import {
  type CampoDeTarea,
  type DatoEnIdioma,
  textoDeTareaEn,
  tituloEscoEn,
  tituloIscoEn,
} from '../dominio/datos-en-idioma.ts';
import type { OcupacionDelGrupo } from '../dominio/grupos.ts';
import type { Datos } from '../dominio/tipos-paquete.ts';
import type { FichaGrupo, FichaOcupacion, TareaFicha } from './fichas.ts';

type Traduccion = string | null;

export type OcupacionTraducida<Ocupacion> = Ocupacion & { titulo_ca: Traduccion };

type TareaTraducida = TareaFicha & { corto_ca: Traduccion; texto_ca: Traduccion };

export type FichaGrupoTraducida = Omit<FichaGrupo, 'tareas' | 'ocupaciones'> & {
  titulo_ca: Traduccion;
  tareas: TareaTraducida[];
  ocupaciones: OcupacionTraducida<OcupacionDelGrupo>[];
};

export type FichaOcupacionTraducida = Omit<FichaOcupacion, 'tareas'> & {
  titulo_ca: Traduccion;
  tituloIsco_ca: Traduccion;
  tareas: TareaTraducida[];
};

export type CandidataTraducida<Ocupacion> = Ocupacion & { titulo_ca: Traduccion; tituloIsco_ca: Traduccion };

function traduccion(dato: DatoEnIdioma | null, idioma: Idioma): Traduccion {
  return idioma !== IDIOMA_POR_DEFECTO && dato?.idioma === idioma ? dato.texto : null;
}

function tituloEscoTraducido(datos: Datos, esco: string, idioma: Idioma): Traduccion {
  return traduccion(tituloEscoEn(datos, esco, idioma), idioma);
}

function textoDeTareaTraducido(datos: Datos, id: string, campo: CampoDeTarea, idioma: Idioma): Traduccion {
  return traduccion(textoDeTareaEn(datos, id, campo, idioma), idioma);
}

function tareaTraducida(datos: Datos, tarea: TareaFicha, idioma: Idioma): TareaTraducida {
  return {
    ...tarea,
    corto_ca: textoDeTareaTraducido(datos, tarea.id, 'corto', idioma),
    texto_ca: textoDeTareaTraducido(datos, tarea.id, 'texto', idioma),
  };
}

export function tituloIscoTraducido(datos: Datos, codigo: string, idioma: Idioma): Traduccion {
  return traduccion(tituloIscoEn(datos, codigo, idioma), idioma);
}

export function ocupacionTraducida<Ocupacion extends OcupacionDelGrupo>(
  datos: Datos,
  ocupacion: Ocupacion,
  idioma: Idioma,
): OcupacionTraducida<Ocupacion> {
  return { ...ocupacion, titulo_ca: tituloEscoTraducido(datos, ocupacion.esco, idioma) };
}

export function fichaGrupoTraducida(datos: Datos, ficha: FichaGrupo, idioma: Idioma): FichaGrupoTraducida {
  return {
    ...ficha,
    titulo_ca: tituloIscoTraducido(datos, ficha.isco08, idioma),
    tareas: ficha.tareas.map((tarea) => tareaTraducida(datos, tarea, idioma)),
    ocupaciones: ficha.ocupaciones.map((ocupacion) => ocupacionTraducida(datos, ocupacion, idioma)),
  };
}

export function fichaOcupacionTraducida(datos: Datos, ficha: FichaOcupacion, idioma: Idioma): FichaOcupacionTraducida {
  return {
    ...ficha,
    titulo_ca: tituloEscoTraducido(datos, ficha.esco, idioma),
    tituloIsco_ca: tituloIscoTraducido(datos, ficha.isco08, idioma),
    tareas: ficha.tareas.map((tarea) => tareaTraducida(datos, tarea, idioma)),
  };
}

export function candidataTraducida<Ocupacion extends Candidata>(
  datos: Datos,
  candidata: Ocupacion,
  idioma: Idioma,
): CandidataTraducida<Ocupacion> {
  return {
    ...candidata,
    titulo_ca: tituloEscoTraducido(datos, candidata.esco, idioma),
    tituloIsco_ca: tituloIscoTraducido(datos, candidata.isco08, idioma),
  };
}
