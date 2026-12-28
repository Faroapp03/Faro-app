import { type EstadoActivacionPrivado, leerEstadoActivacionPrivado } from './activacion.ts';
import { activacionObservada } from './activacion-observada.ts';
import { exigirTrabajo } from './estado-trabajos.js';
import { trabajoEnPlazo } from './programacion-trabajos.ts';
import type { DecisionVigilante, EntradasVigilante } from './vigilante.ts';

export function observarActivacion(entrada: EstadoActivacionPrivado, ahora: number) {
  const ultima = leerEstadoActivacionPrivado(entrada).ultimaActivacion;
  exigirTrabajo(ultima === null || ultima.actualizadoEn <= ahora);
  return ultima === null
    ? null
    : Object.freeze({
        fase: ultima.fase,
        actualizadoEn: ultima.actualizadoEn,
        versionId: ultima.versionId,
        deploymentId: ultima.deploymentId,
      });
}
export function datosSinPublicar(
  entrada: EstadoActivacionPrivado,
): Readonly<{ desde: number | null; solicitudId: string }> | null {
  const ultima = activacionObservada(entrada).ultimaActivacion;
  return ultima === null ? null : { desde: ultima.datosSinPublicarDesde, solicitudId: ultima.solicitudId };
}

export function avisoSinPublicar(
  entrada: EntradasVigilante,
  ahora: number,
  lecturaIncompleta = false,
): DecisionVigilante[] {
  const marca = entrada.candidatoPendiente;
  const pendiente = marca && !trabajoEnPlazo(marca, ahora) ? marca : datosSinPublicar(entrada.activacion);
  if (!pendiente || (marca && pendiente.desde === null) || (lecturaIncompleta && pendiente !== marca)) {
    return [];
  }
  const { desde, solicitudId } = pendiente;
  return [
    {
      clave: 'activacion',
      estado: desde === null ? 'conforme' : 'incidencia',
      motivo: desde === null ? 'sin_datos_validados_por_publicar' : 'datos_validados_sin_publicar',
      observadoEn: ahora,
      referencia: desde === null ? solicitudId : new Date(desde).toISOString(),
    },
  ];
}
