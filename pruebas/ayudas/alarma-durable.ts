import type { CubrirVencimiento } from '../../src/plataforma/acceso-publico/mantenimiento-durable.ts';

export const escribirSinAlarma: CubrirVencimiento = async (_fecha, escribir) => escribir();
export function alarmaDurableDePrueba() {
  let fecha: number | null = null;
  return {
    getAlarm: async (): Promise<number | null> => fecha,
    setAlarm: async (siguiente: number): Promise<void> => {
      fecha = siguiente;
    },
    deleteAlarm: async (): Promise<void> => {
      fecha = null;
    },
  };
}
