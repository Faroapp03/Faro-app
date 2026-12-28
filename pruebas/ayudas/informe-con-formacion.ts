import { formacionDelInforme } from '../../motores/cursos/src/index.ts';
import { construirInforme, type OpcionesInforme, peticionDeFormacion } from '../../src/dominio/informe.ts';
import type { Entrada } from '../../src/dominio/tipos-entrada.ts';
import type { Informe } from '../../src/dominio/tipos-informe.ts';
import type { Datos } from '../../src/dominio/tipos-paquete.ts';

export function construirInformeConFormacion(entrada: Entrada, datos: Datos, opciones: OpcionesInforme = {}): Informe {
  if (opciones.formacion !== undefined) {
    return construirInforme(entrada, datos, opciones);
  }
  const formacion = formacionDelInforme(datos, peticionDeFormacion(entrada, datos, opciones));
  return construirInforme(entrada, datos, { ...opciones, formacion });
}
