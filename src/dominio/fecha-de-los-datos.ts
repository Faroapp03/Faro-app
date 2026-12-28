import { diaUtc, esDiaReal, MS_POR_DIA } from '../comun/tiempo.ts';
import { InvarianteRoto } from './errores.ts';
import type { Datos } from './tipos-paquete.ts';

function copiasDeCursos(datos: Datos): [string, unknown][] {
  return [
    ['formacion.fecha_cursos', datos.formacion?.fecha_cursos],
    ['consorci.fecha_copia', datos.consorci?.fecha_copia],
    ['fundae.consulta', datos.fundae?.consulta],
    ['citilab.copia', datos.citilab?.copia],
  ].filter(([, dia]) => dia !== undefined) as [string, unknown][];
}

export function fechaDeLosDatos(datos: Datos): string | null {
  const dias = copiasDeCursos(datos).map(([fuente, dia]) => {
    if (!esDiaReal(dia)) {
      throw new InvarianteRoto(`La copia de cursos ${fuente} del paquete no es un día real`);
    }
    return dia;
  });
  return dias.length === 0 ? null : dias.reduce((mayor, dia) => (dia > mayor ? dia : mayor));
}

export function primerDiaPosibleDelDispositivo(datos: Datos): string | null {
  const dia = fechaDeLosDatos(datos);
  return dia === null ? null : diaUtc(Date.parse(`${dia}T00:00:00Z`) - MS_POR_DIA);
}
