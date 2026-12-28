import type { Correspondencia, EspecialidadRelacionada } from '../../../compartido/contratos/tipos-formacion.ts';
import { compararTexto } from '../../../src/comun/orden-alfabetico.ts';

const ORDEN_CORRESPONDENCIA: Readonly<Record<Correspondencia, number>> = {
  exacta: 0,
  cercana: 1,
  estrecha: 2,
  amplia: 3,
};
const ORDEN_RELACION = { ocupacion: 0, incluye: 1, grupo: 2, variante: 3, sugerencia: 4 } as const;

type ClavesDeEnlace = Pick<EspecialidadRelacionada, 'relacion' | 'correspondencia'>;

function ordenPorCorrespondencia(a: Correspondencia | null, b: Correspondencia | null): number {
  if (a === null || b === null) {
    return Number(a === null) - Number(b === null);
  }
  return ORDEN_CORRESPONDENCIA[a] - ORDEN_CORRESPONDENCIA[b];
}

export function ordenDeEnlaces(a: ClavesDeEnlace, b: ClavesDeEnlace): number {
  return (
    ORDEN_RELACION[a.relacion] - ORDEN_RELACION[b.relacion] ||
    ordenPorCorrespondencia(a.correspondencia, b.correspondencia)
  );
}

export function ordenEspecialidades(a: EspecialidadRelacionada, b: EspecialidadRelacionada): number {
  const porRelacion = ORDEN_RELACION[a.relacion] - ORDEN_RELACION[b.relacion];
  if (porRelacion !== 0) {
    return porRelacion;
  }
  if (a.parecido === undefined && b.parecido !== undefined) {
    return 1;
  }
  if (a.parecido !== undefined && b.parecido === undefined) {
    return -1;
  }
  const porParecido = a.parecido !== undefined && b.parecido !== undefined ? b.parecido - a.parecido : 0;
  return (
    porParecido ||
    ordenPorCorrespondencia(a.correspondencia, b.correspondencia) ||
    compararTexto(a.nombre, b.nombre, 'es')
  );
}
