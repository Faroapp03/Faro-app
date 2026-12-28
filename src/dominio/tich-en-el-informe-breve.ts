import { diaObservado } from './forma-del-dato-tich.ts';
import { PROXIMA_TICH, TICH_PUBLICADA_SEGUN_CALENDARIO } from './hechos-del-informe-breve.ts';
import type { DatosTich } from './tipos-contexto.ts';
import type { SenalBreve } from './tipos-informe-breve.ts';

export { aniosMedidos } from './forma-del-dato-tich.ts';

export function senalDeLasPersonas(tich: DatosTich | undefined): SenalBreve {
  const nueva = tich?.edicion_nueva;
  const publicadaCal = TICH_PUBLICADA_SEGUN_CALENDARIO;
  const posterior = publicadaCal !== null && tich !== undefined && Number(publicadaCal) > Number(tich.anio);
  const calendario = posterior ? { publicadaSegunCalendario: publicadaCal } : {};
  return tich && nueva
    ? {
        clave: 'personas',
        proxima: PROXIMA_TICH,
        ...calendario,
        publicada: {
          anio: nueva.anio,
          observada: diaObservado(nueva, tich.anio),
          conMicrodatos: nueva.estado === 'pendiente-de-incorporar',
        },
      }
    : { clave: 'personas', proxima: PROXIMA_TICH, ...calendario };
}
