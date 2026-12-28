import { lista } from '../comun/formato.ts';
import type { Lengua } from './lengua.ts';
import type { AlcanceDelUso, DatosTich, UsoDeclaradoDeLaIa, UsoEnLaEncuesta } from './tipos-contexto.ts';
import type { Datos } from './tipos-paquete.ts';

interface CifraDeLaEncuesta {
  codigo: string;
  alcance: AlcanceDelUso;
  encuesta: UsoEnLaEncuesta;
}

function conRespuestasSuficientes(tich: DatosTich, encuesta: UsoEnLaEncuesta | undefined): UsoEnLaEncuesta | null {
  return encuesta && encuesta.muestra >= tich.min_muestra ? encuesta : null;
}

function noSabianComo(tich: DatosTich, isco2: string): UsoDeclaradoDeLaIa['noSabianComo'] {
  const clase = tich.clase_por_isco2[isco2];
  const { anio, no_sabia_como_utilizarlas: porClase } = tich.motivos_no_uso;
  const pct = clase ? porClase[clase] : undefined;
  return clase && pct !== undefined ? { clase, pct, anio } : null;
}

function cifraDelGrupo(tich: DatosTich, isco2: string): CifraDeLaEncuesta | null {
  const granGrupo = isco2.slice(0, 1);
  const bloque = tich.bloque_por_isco2[isco2];
  const enConjunto = bloque ?? (tich.grandes_grupos_enteros.includes(granGrupo) ? granGrupo : null);
  if (enConjunto !== null) {
    const encuesta = conRespuestasSuficientes(
      tich,
      bloque ? tich.espana_bloques[bloque] : tich.espana_isco1[granGrupo],
    );
    if (encuesta) {
      return { codigo: enConjunto, alcance: 'conjunto', encuesta };
    }
  } else {
    const delGrupo = conRespuestasSuficientes(tich, tich.espana_isco2[isco2]);
    if (delGrupo) {
      return { codigo: isco2, alcance: 'grupo', encuesta: delGrupo };
    }
  }
  const delGranGrupo = conRespuestasSuficientes(tich, tich.espana_isco1[granGrupo]);
  return delGranGrupo ? { codigo: granGrupo, alcance: 'gran-grupo', encuesta: delGranGrupo } : null;
}

function tituloDe(tich: DatosTich, codigo: string, lengua: Pick<Lengua, 'tituloIsco' | 'idioma'>): string {
  const grupos = Object.keys(tich.bloque_por_isco2).filter((isco2) => tich.bloque_por_isco2[isco2] === codigo);
  if (grupos.length === 0) {
    return lengua.tituloIsco(codigo);
  }
  const titulos = grupos.map((isco2, i) => {
    const titulo = lengua.tituloIsco(isco2);
    return i === 0 ? titulo : titulo.charAt(0).toLowerCase() + titulo.slice(1);
  });
  return lista(titulos, lengua.idioma);
}

export function usoDeclaradoDeLaIa(
  datos: Pick<Datos, 'tich'>,
  isco08: string,
  lengua: Pick<Lengua, 'tituloIsco' | 'idioma'>,
): UsoDeclaradoDeLaIa | null {
  const tich = datos.tich;
  if (!tich) {
    return null;
  }
  const isco2 = isco08.slice(0, 2);
  const cifra = cifraDelGrupo(tich, isco2);
  if (!cifra) {
    return null;
  }
  const { codigo, alcance, encuesta } = cifra;
  return {
    anio: tich.anio,
    codigo,
    grupo: tituloDe(tich, codigo, lengua),
    alcance,
    pct: encuesta.pct,
    intervalo: [encuesta.ic95[0], encuesta.ic95[1]],
    noSabianComo: noSabianComo(tich, isco2),
  };
}
