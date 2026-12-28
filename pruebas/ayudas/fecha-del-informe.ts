import { fileURLToPath } from 'node:url';
import { fechaDeLosDatos } from '../../src/dominio/fecha-de-los-datos.ts';
import { cargarDatos } from '../../src/plataforma/node/datos.ts';

const fecha = fechaDeLosDatos(cargarDatos(fileURLToPath(new URL('../../datos/', import.meta.url))));
if (fecha === null) {
  throw new Error('El paquete real no trae ninguna copia de cursos con fecha');
}
export const FECHA_DEL_INFORME: string = fecha;
