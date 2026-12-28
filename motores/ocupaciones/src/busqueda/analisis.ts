import type { Datos } from '../../../../src/dominio/tipos-paquete.ts';
import type { Area } from './area.ts';
import type { Correccion } from './consulta.ts';
import type { PistaDeSector } from './contexto.ts';
import { delSepe } from './denominaciones.ts';
import { buscarConTodo, type Candidata, type OpcionesDeBusqueda } from './ocupaciones.ts';

interface CandidataDeBusqueda extends Candidata {
  cno11: string[];
}

interface GrupoDeBusqueda {
  isco08: string;
  puntos: number;
  esco: string[];
  cno11: string[];
}

export interface ResultadoDeBusqueda {
  candidatas: CandidataDeBusqueda[];
  grupos: GrupoDeBusqueda[];
  pistasDeSector: PistaDeSector[];
  necesitaPrecision?: string;
  lugar?: string;
  correcciones?: Correccion[];
  idiomasBuscados: ('es' | 'ca')[];
  area?: Area;
  soloSector?: string;
  fraseDelSector?: { readonly es: string; readonly ca: string };
  sinComprension?: true;
}

interface OpcionesDeContexto extends OpcionesDeBusqueda {
  limite?: number;
}

function gruposCno(datos: Datos, esco: string, isco08: string): string[] {
  const delSepeDeEsta = delSepe(datos).get(esco)?.cno11 ?? [];
  if (delSepeDeEsta.length) {
    return delSepeDeEsta;
  }
  return [...new Set((datos.clasificaciones.isco08_a_cno11[isco08] ?? []).map(({ cno11 }) => cno11))];
}

function agrupar(candidatas: readonly CandidataDeBusqueda[]): GrupoDeBusqueda[] {
  const grupos = new Map<string, GrupoDeBusqueda>();
  for (const candidata of candidatas) {
    const grupo = grupos.get(candidata.isco08);
    if (grupo) {
      grupo.esco.push(candidata.esco);
      grupo.cno11 = [...new Set([...grupo.cno11, ...candidata.cno11])];
    } else {
      grupos.set(candidata.isco08, {
        isco08: candidata.isco08,
        puntos: candidata.puntos,
        esco: [candidata.esco],
        cno11: [...candidata.cno11],
      });
    }
  }
  return [...grupos.values()];
}

export function buscarConContexto(
  datos: Datos,
  texto: string,
  { limite, ...opciones }: OpcionesDeContexto = {},
): ResultadoDeBusqueda {
  const busqueda = buscarConTodo(datos, texto, limite, opciones);
  const candidatas = busqueda.candidatas.map((candidata) => ({
    ...candidata,
    cno11: gruposCno(datos, candidata.esco, candidata.isco08),
  }));
  return {
    candidatas,
    grupos: agrupar(candidatas),
    pistasDeSector: busqueda.pistasDeSector,
    ...(busqueda.necesitaPrecision ? { necesitaPrecision: busqueda.necesitaPrecision } : {}),
    ...(busqueda.partido.lugar ? { lugar: busqueda.partido.lugar } : {}),
    ...(busqueda.correcciones.length ? { correcciones: busqueda.correcciones } : {}),
    idiomasBuscados: busqueda.idiomasBuscados,
    ...(busqueda.area ? { area: busqueda.area } : {}),
    ...(busqueda.sinComprension ? { sinComprension: true as const } : {}),
  };
}
