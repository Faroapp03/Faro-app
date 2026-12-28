import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatosGlobales } from '../../datos-globales/datos.ts';
import { datosGlobalesDelTexto, RUTA_DATOS_GLOBALES } from '../datos-globales.ts';

export function cargarDatosGlobalesDeLaWeb(web: string): DatosGlobales | null {
  let texto: string;
  try {
    texto = readFileSync(join(web, RUTA_DATOS_GLOBALES), 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  return datosGlobalesDelTexto(texto);
}
