import type { Candidata } from '../../motores/ocupaciones/src/index.ts';
import { franja } from '../dominio/franjas.ts';
import { type MarcasDelGrupo, marcasDelGrupo, type OcupacionDelGrupo, ocupacionesDelGrupo } from '../dominio/grupos.ts';
import type { Franja } from '../dominio/tipos-informe.ts';
import type { Datos, DatosOit, PoliticaReferencias } from '../dominio/tipos-paquete.ts';

export const TAREAS_TIPICAS = 3;

type TareaOit = DatosOit['tareas'][string];

export interface TareaFicha {
  id: string;
  indice: number;
  corto: string | null;
  texto_es: string | null;
  texto_en: string;
  traduccionPendiente: boolean;
  nota: number;
  margen: [number, number] | null;
  franja: Franja;
}

export interface FichaOcupacion {
  esco: string;
  titulo: string;
  descripcion: string;
  isco08: string;
  tituloIsco: string;
  oit: { media: number | null; gradiente: string | null } | null;
  tareas: TareaFicha[];
}

export interface FichaGrupo extends MarcasDelGrupo {
  isco08: string;
  titulo: string;
  oit: { media: number | null; gradiente: string | null } | null;
  tareas: TareaFicha[];
  ocupaciones: readonly OcupacionDelGrupo[];
}

interface TareaConNota {
  id: string;
  tarea: TareaOit;
  nota: number;
}

type TareasPorGrupo = Map<string, TareaConNota[]>;

const tareasPorDatos = new WeakMap<Datos, TareasPorGrupo>();

function indiceDeTareas(datos: Datos): TareasPorGrupo {
  const guardado = tareasPorDatos.get(datos);
  if (guardado) {
    return guardado;
  }
  const porGrupo: TareasPorGrupo = new Map();
  for (const [id, tarea] of Object.entries(datos.oit.tareas)) {
    const { nota } = tarea;
    if (nota === null) {
      continue;
    }
    const delGrupo = porGrupo.get(tarea.isco08);
    if (delGrupo) {
      delGrupo.push({ id, tarea, nota });
    } else {
      porGrupo.set(tarea.isco08, [{ id, tarea, nota }]);
    }
  }
  for (const delGrupo of porGrupo.values()) {
    delGrupo.sort((a, b) => a.tarea.indice - b.tarea.indice);
  }
  tareasPorDatos.set(datos, porGrupo);
  return porGrupo;
}

function tareasConNota(datos: Datos, isco08: string): readonly TareaConNota[] {
  return indiceDeTareas(datos).get(isco08) ?? [];
}

function tareaFicha(datos: Datos, { id, tarea, nota }: TareaConNota): TareaFicha {
  const traduccion = datos.textos.tareas[id];
  return {
    id,
    indice: tarea.indice,
    corto: traduccion?.corto ?? null,
    texto_es: traduccion?.texto_es ?? null,
    texto_en: tarea.texto_en,
    traduccionPendiente: !traduccion,
    nota,
    margen: tarea.margen,
    franja: franja(nota),
  };
}

export function conTareasTipicas(
  datos: Datos,
  candidatas: readonly Candidata[],
): (Candidata & { tareasTipicas: string[] })[] {
  return candidatas.map((candidata) => ({
    ...candidata,
    tareasTipicas: tareasConNota(datos, candidata.isco08)
      .map(({ id }) => datos.textos.tareas[id]?.corto)
      .filter((corto): corto is string => !!corto)
      .slice(0, TAREAS_TIPICAS),
  }));
}

export function tareasOficiales(datos: Datos, isco08: string): TareaFicha[] {
  return tareasConNota(datos, isco08).map((conNota) => tareaFicha(datos, conNota));
}

export function fichaOcupacion(datos: Datos, esco: string): FichaOcupacion | null {
  const ocupacion = datos.esco.ocupaciones[esco];
  if (!ocupacion) {
    return null;
  }
  const oit = datos.oit.ocupaciones[ocupacion.isco08];
  const tareas = tareasOficiales(datos, ocupacion.isco08);
  return {
    esco,
    titulo: ocupacion.titulo,
    descripcion: ocupacion.descripcion ?? '',
    isco08: ocupacion.isco08,
    tituloIsco: datos.clasificaciones.isco08_es[ocupacion.isco08] ?? ocupacion.isco08,
    oit: oit ? { media: oit.media, gradiente: oit.gradiente } : null,
    tareas,
  };
}

export function fichaGrupo(datos: Datos, isco08: string, politica: PoliticaReferencias): FichaGrupo {
  const oit = datos.oit.ocupaciones[isco08];
  return {
    isco08,
    titulo: datos.clasificaciones.isco08_es[isco08] as string,
    oit: oit ? { media: oit.media, gradiente: oit.gradiente } : null,
    tareas: tareasOficiales(datos, isco08),
    ocupaciones: ocupacionesDelGrupo(datos, isco08),
    ...marcasDelGrupo(datos, isco08, politica),
  };
}
