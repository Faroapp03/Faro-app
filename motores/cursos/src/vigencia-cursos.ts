import { MAX_DIAS_COPIA_CURSOS } from '../../../compartido/contratos/formacion-del-informe.ts';
import type { MomentoCurso } from '../../../compartido/contratos/tipos-formacion.ts';
import { diasEntreFechas } from '../../../compartido/utilidades/fechas.ts';

export type { ClavesDeOrden } from '../../../compartido/utilidades/orden-de-convocatorias.ts';
export { ordenDeConvocatorias } from '../../../compartido/utilidades/orden-de-convocatorias.ts';
export { diasEntreFechas, MAX_DIAS_COPIA_CURSOS };

const MODALIDADES_A_DISTANCIA: ReadonlySet<string> = new Set(['Teleformació', 'Adaptada a Aula virtual']);

export function momentoDelCurso(
  { inicio, fin }: { inicio: string | null; fin: string | null },
  hoy: string,
): MomentoCurso | 'terminado' {
  if (fin && fin < hoy) {
    return 'terminado';
  }
  if (!inicio) {
    return 'sin-fecha';
  }
  return inicio > hoy ? 'por-iniciar' : 'iniciado';
}

export function esADistancia(modalidad: string): boolean {
  return MODALIDADES_A_DISTANCIA.has(modalidad);
}

export function esCopiaAntigua(fechaCopia: string, hoy: string): boolean {
  return !(diasEntreFechas(fechaCopia, hoy) <= MAX_DIAS_COPIA_CURSOS);
}
