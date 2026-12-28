import { MS_POR_SEGUNDO } from '../../comun/tiempo.ts';

const SEGUNDOS_DE_ESPERA = 20;
export const ESPERA_MAXIMA_DE_LOS_EXTRAS_MS = SEGUNDOS_DE_ESPERA * MS_POR_SEGUNDO;

export type Plazo = (ms: number) => { readonly vencido: Promise<void>; readonly cancelar: () => void };

const plazoReal: Plazo = (ms) => {
  let id: ReturnType<typeof setTimeout> | undefined;
  const vencido = new Promise<void>((resolver) => {
    id = setTimeout(resolver, ms);
  });
  return { vencido, cancelar: () => clearTimeout(id) };
};

export function crearEsperaDeLosExtras(
  cargas: readonly Promise<unknown>[],
  ms: number,
  plazo: Plazo = plazoReal,
): () => Promise<boolean> {
  let terminadas = false;
  const todas = Promise.allSettled(cargas).then(() => {
    terminadas = true;
    return true;
  });
  return async () => {
    if (terminadas) {
      return true;
    }
    const { vencido, cancelar } = plazo(ms);
    try {
      return await Promise.race([todas, vencido.then(() => false)]);
    } finally {
      cancelar();
    }
  };
}
