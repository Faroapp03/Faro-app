import { VARIABLE_DE_LA_CLAVE_DIARIA } from '../../herramientas/firmas/firmar-manifiesto.ts';
import {
  entornoParaConstruirSinPublicar,
  VARIABLE_DE_LA_RAIZ_DE_PRUEBA,
} from '../../herramientas/firmas/raiz-de-prueba.ts';

export function entornoDeFirmasDePrueba(): Record<string, string> {
  const heredadas = Object.fromEntries(
    [VARIABLE_DE_LA_RAIZ_DE_PRUEBA, VARIABLE_DE_LA_CLAVE_DIARIA].flatMap((nombre) => {
      const valor = process.env[nombre];
      return valor ? [[nombre, valor]] : [];
    }),
  );
  return { ...heredadas, ...entornoParaConstruirSinPublicar(heredadas) };
}
