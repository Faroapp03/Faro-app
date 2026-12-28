import type { Lengua } from './lengua.ts';
import { ANIO_CENSO_2021, TODOS_LOS_GRUPOS } from './personas-ocupadas.ts';
import { periodoDelObservatori } from './provincias.ts';
import type { PerfilDelGrupo } from './tipos-contexto.ts';
import type { BloqueComparado, FilaComparada, FrenteAlConjunto } from './tipos-frente-al-conjunto.ts';
import type { GrupoContratacion, GrupoOcupados } from './tipos-informe.ts';
import type { Datos } from './tipos-paquete.ts';

const CENSO_2021 = { anio: ANIO_CENSO_2021 };

export interface GrupoParaComparar {
  ocupados: GrupoOcupados[];
  contratacion: GrupoContratacion[];
  perfil: PerfilDelGrupo[];
  variacionConjunto: number | null;
}

function fila(
  dato: FilaComparada['dato'],
  cuando: FilaComparada['cuando'],
  grupo: number | null | undefined,
  conjunto: number | null | undefined,
): FilaComparada[] {
  return grupo === null || grupo === undefined || conjunto === null || conjunto === undefined
    ? []
    : [{ dato, cuando, grupo, conjunto }];
}

function delGrupo(filas: FilaComparada[], codigo: string, nombre: string, nombrado: string): FilaComparada[] {
  return codigo === nombrado ? filas : filas.map((una) => ({ ...una, otroGrupo: nombre }));
}

function quien(datos: Datos, ocupados: GrupoOcupados | undefined, nombrado: string): FilaComparada[] {
  if (!ocupados) {
    return [];
  }
  const conjunto = datos.censo?.ocupados_cataluna;
  const mujeresConjunto =
    ocupados.organismo === 'Idescat'
      ? datos.ocupados?.cataluna_cno3[TODOS_LOS_GRUPOS]?.[ocupados.anio]?.pct_mujeres
      : conjunto?.pct_mujeres;
  const filas = [
    ...fila('mujeres', { anio: ocupados.anio }, ocupados.pctMujeres, mujeresConjunto),
    ...fila('menores30', CENSO_2021, ocupados.pctMenores30, conjunto?.pct_menores_30),
    ...fila('mayores55', CENSO_2021, ocupados.pct55, conjunto?.pct_55_o_mas),
  ];
  return delGrupo(filas, ocupados.cno11, ocupados.grupo, nombrado);
}

function estudios(datos: Datos, perfil: PerfilDelGrupo): FilaComparada[] {
  const conjunto = datos.censo?.perfil_cataluna?.estudios;
  if (!conjunto) {
    return [];
  }
  return [
    ...fila('obligatoria', CENSO_2021, perfil.estudios.obligatoria, conjunto.hasta_secundaria_obligatoria),
    ...fila('bachillerato', CENSO_2021, perfil.estudios.bachillerato, conjunto.bachillerato),
    ...fila('fpGradoMedio', CENSO_2021, perfil.estudios.fpGradoMedio, conjunto.fp_grado_medio),
    ...fila('fpGradoSuperior', CENSO_2021, perfil.estudios.fpGradoSuperior, conjunto.fp_grado_superior),
    ...fila('universitarios', CENSO_2021, perfil.estudios.universitarios, conjunto.universitarios),
  ];
}

function contrato(
  datos: Datos,
  perfil: PerfilDelGrupo,
  contratacion: GrupoContratacion[],
  lengua: Lengua,
): FilaComparada[] {
  const situacion = datos.censo?.perfil_cataluna?.situacion;
  const filas = situacion
    ? [
        ...fila('indefinido', CENSO_2021, perfil.situacion.indefinido, situacion.indefinido),
        ...fila('cuentaPropia', CENSO_2021, perfil.situacion.cuentaPropia, situacion.cuenta_propia),
      ]
    : [];
  const observatori = datos.observatori;
  if (!observatori || contratacion.length !== 1) {
    return filas;
  }
  const { cno11, grupo } = contratacion[0] as GrupoContratacion;
  const periodo = { periodo: periodoDelObservatori(observatori, lengua.idioma) };
  const indefinidos = observatori.cataluna.cno4[cno11]?.pct_indefinidos;
  const firmados = fila('indefinidosFirmados', periodo, indefinidos, observatori.cataluna.total.pct_indefinidos);
  return [...filas, ...delGrupo(firmados, cno11, grupo, perfil.cno11)];
}

function crece(
  datos: Datos,
  grupo: GrupoParaComparar,
  ocupados: GrupoOcupados | undefined,
  lengua: Lengua,
): FilaComparada[] {
  const nombrado = grupo.perfil[0]?.cno11 ?? '';
  const variacion = ocupados?.variacion;
  const filas =
    ocupados && variacion
      ? delGrupo(
          fila('ocupadosCrece', { desde: variacion.desde, hasta: variacion.hasta }, variacion.pct, variacion.conjunto),
          ocupados.cno11,
          ocupados.grupo,
          nombrado,
        )
      : [];
  if (grupo.contratacion.length !== 1 || !datos.cataluna) {
    return filas;
  }
  const enSuIdioma = datos.observatori && periodoDelObservatori(datos.observatori, lengua.idioma);
  const periodo = { periodo: enSuIdioma ?? lengua.original(datos.cataluna.periodo_contratacion, 'es') };
  const { cno11, grupo: nombre, variacion: contratadas } = grupo.contratacion[0] as GrupoContratacion;
  const contratadasCrece = fila('contratadasCrece', periodo, contratadas, grupo.variacionConjunto);
  return [...filas, ...delGrupo(contratadasCrece, cno11, nombre, nombrado)];
}

export function frenteAlConjunto(datos: Datos, grupo: GrupoParaComparar, lengua: Lengua): FrenteAlConjunto | null {
  if (grupo.perfil.length !== 1 || !datos.censo?.perfil_cataluna) {
    return null;
  }
  const perfil = grupo.perfil[0] as PerfilDelGrupo;
  const ocupados = grupo.ocupados.length === 1 ? grupo.ocupados[0] : undefined;
  const bloques: BloqueComparado[] = [
    { pregunta: 'quien' as const, filas: quien(datos, ocupados, perfil.cno11) },
    { pregunta: 'estudios' as const, filas: estudios(datos, perfil) },
    { pregunta: 'contrato' as const, filas: contrato(datos, perfil, grupo.contratacion, lengua) },
    { pregunta: 'crece' as const, filas: crece(datos, grupo, ocupados, lengua) },
  ].filter(({ filas }) => filas.length > 0);
  return bloques.length ? { cno11: perfil.cno11, grupo: perfil.grupo, amplio: perfil.amplio, bloques } : null;
}
