import {
  type ActivacionPrivada,
  dosServicios,
  type EstadoActivacionPrivado,
  leerEstadoActivacionPrivado,
} from './activacion.ts';
import { type EstadoActivacion, leerEstadoActivacion } from './estado-activacion.js';
import type { TrabajoActualizacion } from './trabajos.ts';

function servidoDetenida(a: ActivacionPrivada): 'cursos-nuevo' | 'cambiado' | 'desconocido' | null {
  if (!a.detenida) {
    return null;
  }
  const { observado } = a.detenida;
  if (observado === null) {
    return 'desconocido';
  }
  const anterior = a.evidencia?.anterior;
  const cursosNuevo =
    'principal' in observado &&
    anterior !== undefined &&
    'principal' in anterior &&
    observado.cursos.versionId === a.versionIdCursos &&
    observado.principal.versionId === anterior.principal.versionId;
  return cursosNuevo ? 'cursos-nuevo' : 'cambiado';
}
function datosSinPublicarDesde(a: ActivacionPrivada): number | null {
  if (a.fase === 'abandonada' || (a.fase === 'rechazada' && a.error !== 'candidato_no_verificable')) {
    return a.reintento?.abandonadaEn ?? a.actualizadoEn;
  }
  return a.reintento && a.fase !== 'confirmada' && a.fase !== 'rechazada' ? a.reintento.abandonadaEn : null;
}
export interface TrabajosObservados {
  readonly revision: number;
  readonly ultimoTrabajo: Pick<
    TrabajoActualizacion,
    'solicitudId' | 'revisionReserva' | 'revisionBase' | 'estado' | 'resultado'
  > | null;
}
function oportunidadAbierta(revisionTrabajos: number, trabajos: TrabajosObservados): boolean {
  const t = trabajos.ultimoTrabajo;
  return (
    trabajos.revision === revisionTrabajos ||
    (t !== null &&
      t.revisionBase === revisionTrabajos &&
      (t.estado !== 'terminado' || t.resultado?.resultado === 'sin-pendientes'))
  );
}
function reintentoObservado(
  a: ActivacionPrivada,
  trabajos: TrabajosObservados | undefined,
): 'previsto' | 'es-reintento' | 'sin-artefacto' | null {
  if (a.reintento) {
    return 'es-reintento';
  }
  if (a.reintentoDescartado) {
    return a.reintentoDescartado;
  }
  const previsto =
    a.abandono?.motivo === 'rechazo-previo' &&
    a.revisionTrabajos !== undefined &&
    trabajos !== undefined &&
    oportunidadAbierta(a.revisionTrabajos, trabajos);
  return previsto ? 'previsto' : null;
}
function cierreObservado(
  a: ActivacionPrivada,
  revision: number,
  trabajos: TrabajosObservados | undefined,
): { estado: 'en-curso' | 'no-cumplido' | 'sin-constancia' | 'web-cambiada'; caducaEn: number } | null {
  const c = a.cierre;
  if (!c) {
    return null;
  }
  if (c.estado === 'web-cambiada') {
    return { estado: 'web-cambiada', caducaEn: c.caducaEn };
  }
  if (!trabajos) {
    return null;
  }
  const t = trabajos.ultimoTrabajo;
  const suyo =
    c.revisionActivacion === revision &&
    t?.solicitudId === c.trabajo.solicitudId &&
    t.revisionReserva === c.trabajo.revisionReserva;
  if (!suyo) {
    return { estado: 'no-cumplido', caducaEn: c.caducaEn };
  }
  if (t.estado !== 'terminado') {
    return { estado: 'en-curso', caducaEn: c.caducaEn };
  }
  const conRecibo = ['validado', 'sin-pendientes', 'rechazado'].includes(t.resultado?.resultado ?? '');
  return { estado: conRecibo ? 'sin-constancia' : 'no-cumplido', caducaEn: c.caducaEn };
}
export function activacionObservada(entrada: unknown, trabajos?: TrabajosObservados): EstadoActivacion {
  const privado: EstadoActivacionPrivado = leerEstadoActivacionPrivado(entrada);
  const ultima = privado.ultimaActivacion;
  return leerEstadoActivacion({
    version: privado.version,
    revision: privado.revision,
    ultimaActivacion:
      ultima === null
        ? null
        : {
            solicitudId: ultima.trabajo.solicitudId,
            revisionReserva: ultima.trabajo.revisionReserva,
            fase: ultima.fase,
            dosServicios: dosServicios(ultima),
            motivoAbandono: ultima.abandono?.motivo ?? null,
            reintento: reintentoObservado(ultima, trabajos),
            datosSinPublicarDesde: datosSinPublicarDesde(ultima),
            cierre: cierreObservado(ultima, privado.revision, trabajos),
            motivoDetenida: ultima.detenida?.motivo ?? null,
            servidoDetenida: servidoDetenida(ultima),
            creadoEn: ultima.creadoEn,
            actualizadoEn: ultima.actualizadoEn,
            versionId: ultima.fase === 'abandonada' ? null : ultima.versionId,
            deploymentId: ultima.deploymentId,
            error: ultima.error,
          },
  });
}
