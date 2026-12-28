import { crearFirmador } from '../../src/seguridad/firma.ts';

export const DATOS_FIRMADOS = { grupo: '5131', estimacion: 0.42 };
export const claves: (CryptoKey | undefined)[] = [];

export async function crearMotorLocal(_base: URL, { secretoFirma }: { secretoFirma?: CryptoKey } = {}) {
  claves.push(secretoFirma);
  const firmador = await crearFirmador(secretoFirma);
  return {
    necesitaElResto: () => false,
    completar: async () => {},
    responder: async () => Response.json({ firma: await firmador.firmar(DATOS_FIRMADOS) }),
  };
}
