import { compararTexto } from '../comun/orden-alfabetico.ts';
import { baseDeLaEstimacion, referenciasPara } from './referencias.ts';
import type { Datos, PoliticaReferencias } from './tipos-paquete.ts';

const CIFRAS_GRUPO = 4;

export interface OcupacionDelGrupo {
  readonly esco: string;
  readonly titulo: string;
}

export interface MarcasDelGrupo {
  sinTareasOit: boolean;
  referenciasSubgrupo: boolean;
  sinReferencias: boolean;
}

export interface HijoDeGrupo {
  isco08: string;
  titulo: string;
  ocupaciones: number;
}

interface IndiceGrupos {
  ocupacionesPorGrupo: Map<string, OcupacionDelGrupo[]>;
  ocupacionesPorPrefijo: Map<string, number>;
}

const indicesPorDatos = new WeakMap<Datos, IndiceGrupos>();

function porTitulo(a: { titulo: string }, b: { titulo: string }): number {
  return compararTexto(a.titulo, b.titulo, 'es');
}

function indiceDe(datos: Datos): IndiceGrupos {
  const guardado = indicesPorDatos.get(datos);
  if (guardado) {
    return guardado;
  }
  const ocupacionesPorGrupo = new Map<string, OcupacionDelGrupo[]>();
  const ocupacionesPorPrefijo = new Map<string, number>();
  for (const [esco, ocupacion] of Object.entries(datos.esco.ocupaciones)) {
    const lista = ocupacionesPorGrupo.get(ocupacion.isco08) ?? [];
    lista.push({ esco, titulo: ocupacion.titulo });
    ocupacionesPorGrupo.set(ocupacion.isco08, lista);
    for (let cifras = 1; cifras <= ocupacion.isco08.length; cifras++) {
      const prefijo = ocupacion.isco08.slice(0, cifras);
      ocupacionesPorPrefijo.set(prefijo, (ocupacionesPorPrefijo.get(prefijo) ?? 0) + 1);
    }
  }
  for (const lista of ocupacionesPorGrupo.values()) {
    lista.sort(porTitulo);
  }
  const nuevo = { ocupacionesPorGrupo, ocupacionesPorPrefijo };
  indicesPorDatos.set(datos, nuevo);
  return nuevo;
}

function sinNivelRepetido(datos: Datos, hijo: HijoDeGrupo): HijoDeGrupo {
  const nietos = hijosDe(datos, hijo.isco08);
  const unico = nietos?.length === 1 ? nietos[0] : undefined;
  return unico?.titulo === hijo.titulo ? sinNivelRepetido(datos, unico) : hijo;
}

export function tituloIsco(datos: Datos, codigo: string): string | null {
  return Object.hasOwn(datos.clasificaciones.isco08_es, codigo)
    ? (datos.clasificaciones.isco08_es[codigo] as string)
    : null;
}

export function esGrupoValido(datos: Datos, codigo: string): boolean {
  return /^\d+$/.test(codigo) && codigo.length === CIFRAS_GRUPO && tituloIsco(datos, codigo) !== null;
}

export function ocupacionesDelGrupo(datos: Datos, isco08: string): readonly OcupacionDelGrupo[] {
  return indiceDe(datos).ocupacionesPorGrupo.get(isco08) ?? [];
}

export function marcasDelGrupo(
  datos: Datos,
  isco08: string,
  politica: PoliticaReferencias = 'ocupacion',
): MarcasDelGrupo {
  const conTareasOit = referenciasPara(datos, isco08, 'ocupacion')?.base === 'ocupacion';
  const base = baseDeLaEstimacion(datos, isco08, politica);
  return { sinTareasOit: !conTareasOit, referenciasSubgrupo: base === 'subgrupo', sinReferencias: base === null };
}

export function hijosDe(datos: Datos, padre: string): HijoDeGrupo[] | null {
  if (padre.length >= CIFRAS_GRUPO || (padre !== '' && tituloIsco(datos, padre) === null)) {
    return null;
  }
  const { ocupacionesPorPrefijo } = indiceDe(datos);
  return Object.entries(datos.clasificaciones.isco08_es)
    .filter(([codigo]) => codigo.length === padre.length + 1 && codigo.startsWith(padre))
    .map(([codigo, titulo]) => ({ isco08: codigo, titulo, ocupaciones: ocupacionesPorPrefijo.get(codigo) ?? 0 }))
    .sort(porTitulo);
}

export function hijosParaExplorar(datos: Datos, padre: string): HijoDeGrupo[] | null {
  return hijosDe(datos, padre)?.map((hijo) => sinNivelRepetido(datos, hijo)) ?? null;
}
