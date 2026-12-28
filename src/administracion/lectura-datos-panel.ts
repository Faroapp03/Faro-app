import { type EstadoDatosPanel, type LectorEstadoDatosPanel, leerEstadoDatosPanel } from './estado-datos.js';

export interface LecturaDatosPanel {
  readonly datos: EstadoDatosPanel;
  readonly deLaActualizacionAnterior: boolean;
}
export type LectorDatosPanel = (senal: AbortSignal) => Promise<LecturaDatosPanel>;
export interface FuentesDatosPanel {
  readonly leerEstadoDatos?: LectorEstadoDatosPanel;
  readonly leerDatosConProcedencia?: LectorDatosPanel;
}
export function lectorDatosPanel(fuentes: FuentesDatosPanel): LectorDatosPanel | undefined {
  const { leerEstadoDatos, leerDatosConProcedencia } = fuentes;
  if (leerDatosConProcedencia) {
    return async (senal) => {
      const { datos, deLaActualizacionAnterior } = await leerDatosConProcedencia(senal);
      return { datos: leerEstadoDatosPanel(datos), deLaActualizacionAnterior };
    };
  }
  if (leerEstadoDatos) {
    return async (senal) => ({
      datos: leerEstadoDatosPanel(await leerEstadoDatos(senal)),
      deLaActualizacionAnterior: false,
    });
  }
  return undefined;
}
