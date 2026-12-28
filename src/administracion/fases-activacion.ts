import type { ActivacionPrivada } from './activacion.ts';
import { exigirTrabajo } from './trabajos.ts';

export const FASES_ACTIVACION = [
  'reservada',
  'preparada',
  'subiendo-cursos',
  'cursos-subida',
  'promoviendo-cursos',
  'cursos-confirmado',
  'subiendo',
  'subida',
  'promoviendo',
  'confirmada',
  'rechazada',
  'abandonada',
] as const;
export type FaseActivacion = (typeof FASES_ACTIVACION)[number];
export const FASES_CON_EFECTO: readonly FaseActivacion[] = [
  'subiendo-cursos',
  'promoviendo-cursos',
  'subiendo',
  'promoviendo',
];
const FASES_CURSOS: readonly FaseActivacion[] = [
  'subiendo-cursos',
  'cursos-subida',
  'promoviendo-cursos',
  'cursos-confirmado',
];
const CON_VERSION_CURSOS: readonly FaseActivacion[] = [
  'cursos-subida',
  'promoviendo-cursos',
  'cursos-confirmado',
  'subiendo',
  'subida',
  'promoviendo',
  'confirmada',
];
const CON_DEPLOYMENT_CURSOS: readonly FaseActivacion[] = [
  'cursos-confirmado',
  'subiendo',
  'subida',
  'promoviendo',
  'confirmada',
];
export interface CursosActivacion {
  readonly versionIdCursos: string | null;
  readonly deploymentIdCursos: string | null;
}
export function dosServicios(a: ActivacionPrivada): a is ActivacionPrivada & CursosActivacion {
  return a.versionIdCursos !== undefined;
}
function leerFaseCursos(
  fase: FaseActivacion,
  campos: Pick<ActivacionPrivada, 'evidencia' | 'versionIdCursos' | 'deploymentIdCursos'>,
): void {
  const { evidencia, versionIdCursos, deploymentIdCursos } = campos;
  if (versionIdCursos === undefined) {
    exigirTrabajo(!FASES_CURSOS.includes(fase) && (evidencia === null || !('principal' in evidencia.anterior)));
    return;
  }
  exigirTrabajo(evidencia === null || 'principal' in evidencia.anterior);
  if (fase === 'abandonada') {
    exigirTrabajo(deploymentIdCursos === null || versionIdCursos !== null);
    return;
  }
  exigirTrabajo((versionIdCursos !== null) === CON_VERSION_CURSOS.includes(fase));
  exigirTrabajo((deploymentIdCursos !== null) === CON_DEPLOYMENT_CURSOS.includes(fase));
}
export function leerFase(
  entrada: unknown,
  campos: Pick<
    ActivacionPrivada,
    'evidencia' | 'versionId' | 'deploymentId' | 'error' | 'versionIdCursos' | 'deploymentIdCursos'
  >,
): FaseActivacion {
  const fase = FASES_ACTIVACION.find((f) => f === entrada);
  exigirTrabajo(fase !== undefined);
  leerFaseCursos(fase, campos);
  const { evidencia, versionId, deploymentId, error } = campos;
  if (fase === 'reservada') {
    exigirTrabajo(evidencia === null);
  } else if (fase !== 'rechazada' && fase !== 'abandonada') {
    exigirTrabajo(evidencia !== null);
  }
  const conVersion = fase === 'subida' || fase === 'promoviendo' || fase === 'confirmada';
  exigirTrabajo(fase === 'abandonada' ? versionId === null || evidencia !== null : (versionId !== null) === conVersion);
  exigirTrabajo((deploymentId !== null) === (fase === 'confirmada'));
  exigirTrabajo((error !== null) === (fase === 'rechazada'));
  return fase;
}
