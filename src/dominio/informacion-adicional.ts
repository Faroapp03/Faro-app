import type { Lengua } from './lengua.ts';
import { salariosDelGranGrupo } from './perfil-del-grupo.ts';
import { periodoDelObservatori } from './provincias.ts';
import type { PerfilDelGrupo } from './tipos-contexto.ts';
import type {
  ContratosFirmados,
  Demandantes,
  IndicadoresObservatori,
  InformacionAdicional,
  SalarioPorAntiguedad,
  TramoDeAntiguedad,
} from './tipos-frente-al-conjunto.ts';
import type { GrupoContratacion } from './tipos-informe.ts';
import type { Datos } from './tipos-paquete.ts';

const TRAMOS: readonly { readonly tramo: TramoDeAntiguedad; readonly enLaEncuesta: string }[] = [
  { tramo: 'menosDe1', enLaEncuesta: 'Menos de 1 año' },
  { tramo: 'de1a3', enLaEncuesta: 'De 1 a 3 años' },
  { tramo: 'de4a10', enLaEncuesta: 'De 4 a 10 años' },
  { tramo: 'de11a20', enLaEncuesta: 'De 11 a 20 años' },
  { tramo: 'de21a29', enLaEncuesta: 'De 21 a 29 años' },
  { tramo: 'de30oMas', enLaEncuesta: '30 y más años' },
];
const MIN_TRAMOS = 2;
const SIN_OBSERVATORI: ParteDelObservatori = {
  cno11: null,
  grupo: null,
  periodo: null,
  demandantes: null,
  contratos: null,
};

type ParteDelObservatori = Omit<InformacionAdicional, 'antiguedad'>;

function demandantes(grupo: IndicadoresObservatori, minimo: number): Demandantes | null {
  const { demandantes_no_ocupados_12m: enLos12Meses, demandantes_no_ocupados_media: mediaMensual } = grupo;
  if (enLos12Meses === null || mediaMensual === null || enLos12Meses < minimo) {
    return null;
  }
  return { enLos12Meses, mediaMensual, contratadasPorDemandante: grupo.contratadas_por_demandante };
}

function contratos(
  grupo: IndicadoresObservatori,
  cataluna: IndicadoresObservatori,
  minimo: number,
): ContratosFirmados | null {
  if (grupo.contratos < minimo) {
    return null;
  }
  return {
    contratos: grupo.contratos,
    personas: grupo.personas_contratadas,
    porPersona: grupo.contratos_por_persona,
    porPersonaConjunto: cataluna.contratos_por_persona,
    pctParcial: grupo.pct_parcial,
    pctParcialConjunto: cataluna.pct_parcial,
    diasTemporales: grupo.duracion_media_temporales_dias,
    diasTemporalesConjunto: cataluna.duracion_media_temporales_dias,
  };
}

function antiguedad(datos: Datos, perfil: PerfilDelGrupo[], lengua: Lengua): SalarioPorAntiguedad | null {
  const delGranGrupo = salariosDelGranGrupo(datos, perfil);
  if (!delGranGrupo) {
    return null;
  }
  const { granGrupo, anio } = delGranGrupo;
  const porTramo = delGranGrupo.salarios?.antiguedad ?? {};
  const tramos = TRAMOS.filter(({ enLaEncuesta }) => porTramo[enLaEncuesta] !== undefined).map(
    ({ tramo, enLaEncuesta }) => ({ tramo, euros: porTramo[enLaEncuesta] as number }),
  );
  if (tramos.length < MIN_TRAMOS) {
    return null;
  }
  return { anio, granGrupo, titulo: lengua.tituloCno(granGrupo), tramos };
}

function delObservatori(
  datos: Datos,
  contratacion: readonly GrupoContratacion[],
  lengua: Lengua,
): ParteDelObservatori | null {
  const observatori = datos.observatori;
  if (!observatori || contratacion.length !== 1) {
    return null;
  }
  const { cno11, grupo } = contratacion[0] as GrupoContratacion;
  const indicadores = observatori.cataluna.cno4[cno11];
  if (!indicadores) {
    return null;
  }
  const busca = demandantes(indicadores, observatori.min_base);
  const firmados = contratos(indicadores, observatori.cataluna.total, observatori.min_base);
  if (!busca && !firmados) {
    return null;
  }
  const periodo = periodoDelObservatori(observatori, lengua.idioma);
  return { cno11, grupo, periodo, demandantes: busca, contratos: firmados };
}

export function informacionAdicional(
  datos: Datos,
  contratacion: readonly GrupoContratacion[],
  perfil: PerfilDelGrupo[],
  lengua: Lengua,
): InformacionAdicional | null {
  const observatori = delObservatori(datos, contratacion, lengua);
  const conLosAnios = antiguedad(datos, perfil, lengua);
  if (!observatori && !conLosAnios) {
    return null;
  }
  return { ...(observatori ?? SIN_OBSERVATORI), antiguedad: conLosAnios };
}
