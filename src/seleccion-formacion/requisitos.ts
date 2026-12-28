import type { AfirmacionAprendizaje } from './aprendizaje.ts';
import type { CasoRequisito, FichaAprendizaje, RequisitoRevisado } from './contrato.ts';
import { type DecisionRequisito, REVISION_REQUISITOS } from './requisitos-revisados.ts';

export type Revision = Readonly<Record<string, DecisionRequisito>>;

function idDeRequisito(programa: string, afirmacion: string): string {
  return JSON.stringify([programa, afirmacion]);
}
function decisionVigente(id: string, afirmacion: AfirmacionAprendizaje, revision: Revision): DecisionRequisito | null {
  const decision = Object.hasOwn(revision, id) ? revision[id] : undefined;
  return decision && decision.literal === afirmacion.descripcion ? decision : null;
}
function revisadaSobreOtraCaptura(id: string, afirmacion: AfirmacionAprendizaje, revision: Revision): boolean {
  const decision = decisionVigente(id, afirmacion, revision);
  return decision !== null && !afirmacion.evidencias.some((e) => e.sha256 === decision.revisadaSobre);
}
function caso(decision: DecisionRequisito | null): CasoRequisito {
  if (!decision) {
    return 'sin_revisar';
  }
  return decision.tipo === 'condicion' ? 'condicion' : 'informativa';
}
export function requisitosDeFicha(
  ficha: FichaAprendizaje,
  revision: Revision = REVISION_REQUISITOS,
): RequisitoRevisado[] {
  return ficha.aprendizaje.afirmaciones.flatMap((a) => {
    if (a.dimension !== 'requisito_entrada' || a.descripcion === null) {
      return [];
    }
    const id = idDeRequisito(ficha.programa_id, a.id);
    const decision = decisionVigente(id, a, revision);
    return [
      {
        id,
        programa_id: ficha.programa_id,
        caso: caso(decision),
        descripcion: a.descripcion,
        idioma: ficha.idioma_ficha,
        resumen: decision?.tipo === 'condicion' ? decision.resumen : null,
      },
    ];
  });
}
export function pideConfirmacion(requisito: RequisitoRevisado): boolean {
  return requisito.caso !== 'informativa';
}
export interface MedidaRequisitos {
  readonly condicion: number;
  readonly informativa: number;
  readonly sin_revisar: number;
  readonly decisiones_literal_distinto: number;
  readonly decisiones_sin_afirmacion: number;
  readonly aplicadas_sobre_otra_captura: number;
}
export function medirRequisitos(
  fichas: readonly FichaAprendizaje[],
  revision: Revision = REVISION_REQUISITOS,
): MedidaRequisitos {
  const requisitos = fichas.flatMap((f) => requisitosDeFicha(f, revision));
  const afirmaciones = fichas.flatMap((f) =>
    f.aprendizaje.afirmaciones
      .filter((a) => a.dimension === 'requisito_entrada')
      .map((a) => ({ id: idDeRequisito(f.programa_id, a.id), afirmacion: a })),
  );
  const publicadas = new Set(afirmaciones.map((a) => a.id));
  const contar = (c: CasoRequisito) => requisitos.filter((r) => r.caso === c).length;
  return {
    condicion: contar('condicion'),
    informativa: contar('informativa'),
    sin_revisar: contar('sin_revisar'),
    decisiones_literal_distinto: requisitos.filter((r) => r.caso === 'sin_revisar' && Object.hasOwn(revision, r.id))
      .length,
    decisiones_sin_afirmacion: Object.keys(revision).filter((id) => !publicadas.has(id)).length,
    aplicadas_sobre_otra_captura: afirmaciones.filter((a) => revisadaSobreOtraCaptura(a.id, a.afirmacion, revision))
      .length,
  };
}
