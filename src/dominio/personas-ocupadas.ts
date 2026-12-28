import { type CifrasPorNivel, type GrupoPublicado, grupoDe2, gruposPublicados } from './grupos-del-censo.ts';
import type { Lengua } from './lengua.ts';
import type {
  DatosOcupados,
  OcupadosDelAnio,
  OcupadosEnLaZona,
  OcupadosPorAnio,
  VariacionOcupados,
} from './tipos-contexto.ts';
import type { GrupoOcupados } from './tipos-informe.ts';
import type { CensoGrupo, Datos, DatosCataluna } from './tipos-paquete.ts';

const COMARCA_DEL_BAIX_LLOBREGAT = '11';
const MIN_PERSONAS_VARIACION = 1000;
export const ANIO_CENSO_2021 = '2021';
export const TODOS_LOS_GRUPOS = 'total';
const NIVEL_GRUPO_DE_3 = '3';
const CIFRAS_DEL_GRUPO_DE_2 = 2;

function ultimoAnio(ocupados: DatosOcupados): string {
  return [...ocupados.anios].sort()[ocupados.anios.length - 1] as string;
}

function delAnio(cifras: OcupadosPorAnio | undefined, anio: string, minimo: number): OcupadosDelAnio | null {
  const deEseAnio = cifras?.[anio];
  return deEseAnio && deEseAnio.ocupados >= minimo ? deEseAnio : null;
}

const PROPORCION_A_DECIMAS_DE_PORCENTAJE = 1000;
const DECIMAS_POR_PUNTO = 10;

function enPorcentaje(antes: number, despues: number): number {
  return Math.round(((despues - antes) / antes) * PROPORCION_A_DECIMAS_DE_PORCENTAJE) / DECIMAS_POR_PUNTO;
}

function variacionDe(cifras: OcupadosPorAnio, ocupados: DatosOcupados): VariacionOcupados | null {
  const comparables = ocupados.anios.filter((anio) => anio >= ocupados.comparable_desde).sort();
  const [desde, hasta] = comparables.slice(-2);
  const total = ocupados.cataluna_cno3[TODOS_LOS_GRUPOS];
  if (desde === undefined || hasta === undefined) {
    return null;
  }
  const totalAntes = total?.[desde];
  const totalDespues = total?.[hasta];
  if (!totalAntes || !totalDespues) {
    return null;
  }
  const antes = delAnio(cifras, desde, MIN_PERSONAS_VARIACION);
  const despues = delAnio(cifras, hasta, MIN_PERSONAS_VARIACION);
  if (!antes || !despues) {
    return null;
  }
  const conjunto = enPorcentaje(totalAntes.ocupados, totalDespues.ocupados);
  return { desde, hasta, pct: enPorcentaje(antes.ocupados, despues.ocupados), conjunto };
}

function edadDel2021(cataluna: DatosCataluna, grupo: GrupoPublicado<unknown>): CensoGrupo | undefined {
  return (grupo.amplio ? cataluna.ocupados_cno2 : cataluna.ocupados_cno3)[grupo.codigo];
}

function grupoDelCensoAnual(
  datos: Datos,
  grupo: GrupoPublicado<OcupadosPorAnio>,
  anio: string,
  lengua: Lengua,
): Omit<GrupoOcupados, 'variacion'> {
  const edad = datos.cataluna ? edadDel2021(datos.cataluna, grupo) : undefined;
  const delGrupo = grupo.cifras[anio] as OcupadosDelAnio;
  return {
    cno11: grupo.codigo,
    grupo: lengua.tituloCno(grupo.codigo),
    amplio: grupo.amplio,
    organismo: 'Idescat',
    anio,
    personas: delGrupo.ocupados,
    pctMujeres: delGrupo.pct_mujeres,
    pctMenores30: edad?.pct_menores_30 ?? null,
    pct55: edad?.pct_55_o_mas ?? null,
  };
}

function delCensoAnual(datos: Datos, ocupados: DatosOcupados, cnos: string[], lengua: Lengua): GrupoOcupados[] {
  const anio = ultimoAnio(ocupados);
  const cifras: CifrasPorNivel<OcupadosPorAnio> = {
    de3: ocupados.cataluna_cno3,
    de2: ocupados.cataluna_cno2,
    vale: (delGrupo) => delAnio(delGrupo, anio, ocupados.min_personas) !== null,
  };
  return gruposPublicados(datos, cnos, cifras).map((grupo) => ({
    ...grupoDelCensoAnual(datos, grupo, anio, lengua),
    variacion: variacionDe(grupo.cifras, ocupados),
  }));
}

function grupoDelCenso2021(grupo: GrupoPublicado<CensoGrupo>, lengua: Lengua): GrupoOcupados {
  const { codigo, amplio, cifras: censo } = grupo;
  return {
    cno11: codigo,
    grupo: lengua.tituloCno(codigo),
    amplio,
    organismo: 'INE',
    anio: ANIO_CENSO_2021,
    personas: censo.ocupados,
    pctMujeres: censo.pct_mujeres,
    pctMenores30: censo.pct_menores_30,
    pct55: censo.pct_55_o_mas,
    variacion: null,
  };
}

function tieneUnSoloGrupo(datos: Datos, codigo: string): boolean {
  return (
    Object.values(datos.clasificaciones.cno11).filter(
      ({ nivel, padre }) => nivel === NIVEL_GRUPO_DE_3 && padre === codigo,
    ).length === 1
  );
}

export function personasOcupadas(
  datos: Datos,
  cataluna: DatosCataluna,
  cnos: string[],
  lengua: Lengua,
): GrupoOcupados[] {
  if (datos.ocupados) {
    return delCensoAnual(datos, datos.ocupados, cnos, lengua);
  }
  const cifras = { de3: cataluna.ocupados_cno3, de2: cataluna.ocupados_cno2, vale: () => true };
  return gruposPublicados(datos, cnos, cifras).map((grupo) => grupoDelCenso2021(grupo, lengua));
}

export function ocupadosEnLaZona(datos: Datos, grupos: GrupoOcupados[], lengua: Lengua): OcupadosEnLaZona[] {
  const comarca = datos.ocupados?.territorios[COMARCA_DEL_BAIX_LLOBREGAT];
  if (!datos.ocupados || !comarca) {
    return [];
  }
  const { min_personas: minPersonas } = datos.ocupados;
  const porCodigo = new Map<string, OcupadosEnLaZona>();
  for (const { cno11, anio, organismo } of grupos) {
    if (organismo !== 'Idescat') {
      continue;
    }
    const codigo = cno11.length === CIFRAS_DEL_GRUPO_DE_2 ? cno11 : grupoDe2(datos, cno11);
    const cifras = delAnio(comarca.cno2[codigo], anio, minPersonas);
    if (!cifras || porCodigo.has(codigo)) {
      continue;
    }
    const amplio = codigo !== cno11 && !tieneUnSoloGrupo(datos, codigo);
    const grupo = lengua.tituloCno(codigo);
    porCodigo.set(codigo, { comarca: comarca.nombre, cno11: codigo, grupo, amplio, personas: cifras.ocupados, anio });
  }
  return [...porCodigo.values()];
}
